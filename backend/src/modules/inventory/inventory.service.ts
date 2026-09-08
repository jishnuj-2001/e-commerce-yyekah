import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { InsufficientStockException } from '../../common/errors/commerce.exceptions';
import { AlertsService, AuditService } from '../alerts/alerts.service';
import { estimateDeliveryDays } from '../shipping/eta.util';

/**
 * Inventory model (Shopify-shaped):
 * - Source of truth: per-warehouse StockLevel; ProductVariant.onHand/reserved are sums.
 * - Available (ATP) = onHand − reserved.
 * - Browse/bag only soft-clamps to catalog ATP (no hold) — same spirit as Shopify cart.
 * - Hard guard: checkout reserves under row lock, commit on pay, release on cancel/TTL.
 * - Does not implement Shopify “continue selling when OOS”; tracked stock always gates sell.
 * - Storefront revalidates bag ATP on open/focus and before checkout navigation.
 */

export type StockLine = { variantId: string; quantity: number };

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
    private readonly audit: AuditService,
  ) {}

  async syncVariantTotals(
    tx: Prisma.TransactionClient,
    variantId: string,
  ): Promise<void> {
    const agg = await tx.stockLevel.aggregate({
      where: { variantId },
      _sum: { onHand: true, reserved: true },
    });
    await tx.productVariant.update({
      where: { id: variantId },
      data: {
        onHand: agg._sum.onHand ?? 0,
        reserved: agg._sum.reserved ?? 0,
      },
    });
  }

  async getPrimaryWarehouseId(
    tx?: Prisma.TransactionClient,
  ): Promise<string | null> {
    const db = tx ?? this.prisma;
    const wh = await db.warehouse.findFirst({
      where: { isActive: true, isPrimary: true },
    });
    if (wh) return wh.id;
    const any = await db.warehouse.findFirst({ where: { isActive: true } });
    return any?.id ?? null;
  }

  /**
   * Pick warehouse that can fulfill all lines with lowest ETA to dest pincode.
   */
  async pickFulfillmentWarehouse(params: {
    lines: StockLine[];
    destPincode?: string | null;
    tx?: Prisma.TransactionClient;
  }): Promise<{ warehouseId: string | null; estimatedDays: number | null }> {
    const db = params.tx ?? this.prisma;
    const warehouses = await db.warehouse.findMany({
      where: { isActive: true },
    });
    if (!warehouses.length) {
      return { warehouseId: null, estimatedDays: null };
    }

    const candidates: { warehouseId: string; days: number; isPrimary: boolean }[] =
      [];

    for (const wh of warehouses) {
      let ok = true;
      for (const line of params.lines) {
        if (!line.variantId) continue;
        const level = await db.stockLevel.findUnique({
          where: {
            warehouseId_variantId: {
              warehouseId: wh.id,
              variantId: line.variantId,
            },
          },
        });
        const available = level
          ? Math.max(0, level.onHand - level.reserved)
          : 0;
        if (available < line.quantity) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const days = estimateDeliveryDays(
        wh.pincode,
        params.destPincode || '',
      );
      candidates.push({
        warehouseId: wh.id,
        days,
        isPrimary: wh.isPrimary,
      });
    }

    if (!candidates.length) {
      return { warehouseId: null, estimatedDays: null };
    }

    candidates.sort((a, b) => {
      if (a.days !== b.days) return a.days - b.days;
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      return 0;
    });
    return {
      warehouseId: candidates[0].warehouseId,
      estimatedDays: candidates[0].days,
    };
  }

  private async lockStockLevel(
    tx: Prisma.TransactionClient,
    warehouseId: string,
    variantId: string,
  ) {
    await tx.$executeRaw`
      SELECT id FROM "StockLevel"
      WHERE "warehouseId" = ${warehouseId} AND "variantId" = ${variantId}
      FOR UPDATE
    `;
  }

  /** Reserve at a specific warehouse (or auto-picked). */
  async reserve(
    tx: Prisma.TransactionClient,
    lines: StockLine[],
    warehouseId?: string | null,
  ): Promise<string> {
    let whId = warehouseId ?? null;
    if (!whId) {
      const picked = await this.pickFulfillmentWarehouse({ lines, tx });
      whId = picked.warehouseId;
    }
    if (!whId) {
      throw new BadRequestException('No warehouse available for stock');
    }

    const sorted = [...lines].sort((a, b) =>
      a.variantId.localeCompare(b.variantId),
    );
    for (const line of sorted) {
      await this.lockStockLevel(tx, whId, line.variantId);
      let level = await tx.stockLevel.findUnique({
        where: {
          warehouseId_variantId: {
            warehouseId: whId,
            variantId: line.variantId,
          },
        },
        include: { variant: { select: { sku: true } } },
      });
      if (!level) {
        level = await tx.stockLevel.create({
          data: {
            warehouseId: whId,
            variantId: line.variantId,
            onHand: 0,
            reserved: 0,
          },
          include: { variant: { select: { sku: true } } },
        });
      }
      const available = level.onHand - level.reserved;
      if (available < line.quantity) {
        throw new InsufficientStockException({
          sku: level.variant.sku,
          need: line.quantity,
          available,
        });
      }
      await tx.stockLevel.update({
        where: { id: level.id },
        data: { reserved: { increment: line.quantity } },
      });
      await this.syncVariantTotals(tx, line.variantId);
    }
    return whId;
  }

  async release(
    tx: Prisma.TransactionClient,
    lines: StockLine[],
    warehouseId?: string | null,
  ): Promise<void> {
    const whId = warehouseId ?? (await this.getPrimaryWarehouseId(tx));
    if (!whId) return;
    const sorted = [...lines].sort((a, b) =>
      a.variantId.localeCompare(b.variantId),
    );
    for (const line of sorted) {
      await this.lockStockLevel(tx, whId, line.variantId);
      const level = await tx.stockLevel.findUnique({
        where: {
          warehouseId_variantId: {
            warehouseId: whId,
            variantId: line.variantId,
          },
        },
      });
      if (!level) continue;
      const next = Math.max(0, level.reserved - line.quantity);
      await tx.stockLevel.update({
        where: { id: level.id },
        data: { reserved: next },
      });
      await this.syncVariantTotals(tx, line.variantId);
    }
  }

  async commit(
    tx: Prisma.TransactionClient,
    lines: StockLine[],
    warehouseId?: string | null,
  ): Promise<void> {
    const whId = warehouseId ?? (await this.getPrimaryWarehouseId(tx));
    if (!whId) {
      throw new BadRequestException('No warehouse for stock commit');
    }
    const sorted = [...lines].sort((a, b) =>
      a.variantId.localeCompare(b.variantId),
    );
    for (const line of sorted) {
      await this.lockStockLevel(tx, whId, line.variantId);
      const level = await tx.stockLevel.findUnique({
        where: {
          warehouseId_variantId: {
            warehouseId: whId,
            variantId: line.variantId,
          },
        },
        include: { variant: { select: { sku: true } } },
      });
      if (!level) {
        throw new NotFoundException(
          `Stock level missing for ${line.variantId}`,
        );
      }
      if (level.onHand < line.quantity) {
        throw new BadRequestException(
          `Cannot commit stock for SKU ${level.variant.sku}`,
        );
      }
      // Heal missing/partial holds (e.g. cancel raced after Razorpay success) —
      // still decrement onHand when ATP exists so paid orders don't stick PENDING.
      const reservedRelease = Math.min(level.reserved, line.quantity);
      await tx.stockLevel.update({
        where: { id: level.id },
        data: {
          ...(reservedRelease > 0
            ? { reserved: { decrement: reservedRelease } }
            : {}),
          onHand: { decrement: line.quantity },
        },
      });
      await this.syncVariantTotals(tx, line.variantId);
    }
  }

  /** Restock onHand at warehouse (e.g. cancel after paid). */
  async restock(
    tx: Prisma.TransactionClient,
    lines: StockLine[],
    warehouseId?: string | null,
  ): Promise<void> {
    const whId = warehouseId ?? (await this.getPrimaryWarehouseId(tx));
    if (!whId) return;
    for (const line of lines) {
      await tx.stockLevel.upsert({
        where: {
          warehouseId_variantId: {
            warehouseId: whId,
            variantId: line.variantId,
          },
        },
        create: {
          warehouseId: whId,
          variantId: line.variantId,
          onHand: line.quantity,
          reserved: 0,
        },
        update: { onHand: { increment: line.quantity } },
      });
      await this.syncVariantTotals(tx, line.variantId);
    }
  }

  async adjust(params: {
    variantId: string;
    delta: number;
    reason: string;
    note?: string;
    createdBy?: string;
    warehouseId?: string;
    /** Client-visible baseline — reject if stock changed (e.g. paid order reserved). */
    expectedOnHand: number;
    expectedReserved: number;
  }) {
    const before = await this.prisma.productVariant.findUnique({
      where: { id: params.variantId },
      include: { product: { select: { isOriginal: true } } },
    });
    const updated = await this.prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({
        where: { id: params.variantId },
        include: { product: { select: { isOriginal: true } } },
      });
      if (!variant) throw new NotFoundException('Variant not found');

      let whId = params.warehouseId;
      if (!whId) {
        whId = (await this.getPrimaryWarehouseId(tx)) ?? undefined;
      }
      if (!whId) {
        throw new BadRequestException('warehouseId is required');
      }

      const level = await tx.stockLevel.findUnique({
        where: {
          warehouseId_variantId: {
            warehouseId: whId,
            variantId: params.variantId,
          },
        },
      });

      const currentOnHand = level?.onHand ?? 0;
      const currentReserved = level?.reserved ?? 0;

      if (
        currentOnHand !== params.expectedOnHand ||
        currentReserved !== params.expectedReserved
      ) {
        throw new ConflictException({
          statusCode: 409,
          code: 'STOCK_STALE',
          message: `Stock changed since this screen loaded (on hand ${currentOnHand}, reserved ${currentReserved}). Refresh and try again.`,
          onHand: currentOnHand,
          reserved: currentReserved,
          expectedOnHand: params.expectedOnHand,
          expectedReserved: params.expectedReserved,
        });
      }

      const next = currentOnHand + params.delta;
      if (next < 0) {
        throw new BadRequestException('onHand cannot go below 0');
      }
      if (next < currentReserved) {
        throw new BadRequestException(
          `onHand (${next}) cannot be less than reserved (${currentReserved})`,
        );
      }

      if (!level) {
        if (params.delta < 0) {
          throw new BadRequestException('onHand cannot go below 0');
        }
        await tx.stockLevel.create({
          data: {
            warehouseId: whId,
            variantId: params.variantId,
            onHand: next,
            reserved: 0,
            lowStockAt: variant.lowStockAt,
          },
        });
      } else {
        // Compare-and-set so a paid order / concurrent adjust can't slip through
        // between the stale check and the write.
        const written = await tx.stockLevel.updateMany({
          where: {
            id: level.id,
            onHand: params.expectedOnHand,
            reserved: params.expectedReserved,
          },
          data: { onHand: next },
        });
        if (written.count !== 1) {
          const fresh = await tx.stockLevel.findUnique({
            where: { id: level.id },
          });
          throw new ConflictException({
            statusCode: 409,
            code: 'STOCK_STALE',
            message: `Stock changed while saving (on hand ${fresh?.onHand ?? '?'}, reserved ${fresh?.reserved ?? '?'}). Refresh and try again.`,
            onHand: fresh?.onHand ?? null,
            reserved: fresh?.reserved ?? null,
            expectedOnHand: params.expectedOnHand,
            expectedReserved: params.expectedReserved,
          });
        }
      }

      await this.syncVariantTotals(tx, params.variantId);
      await tx.inventoryAdjustment.create({
        data: {
          variantId: params.variantId,
          warehouseId: whId,
          delta: params.delta,
          reason: params.reason,
          note: params.note,
          createdBy: params.createdBy,
        },
      });

      return tx.productVariant.findUniqueOrThrow({
        where: { id: params.variantId },
        include: { product: { select: { name: true, slug: true } } },
      });
    });
    const wasLow =
      !!before &&
      before.onHand - before.reserved <= before.lowStockAt;
    const isLow =
      updated.onHand - updated.reserved <= updated.lowStockAt;
    if (!wasLow && isLow) {
      void this.alerts
        .emit({
          type: 'inventory.low',
          severity: 'warning',
          title: `Low stock · ${updated.product.name} ${updated.size}`,
          href: '/inventory',
          payload: { variantId: updated.id, sku: updated.sku },
        })
        .catch(() => {});
    }
    void this.audit
      .record({
        actorId: params.createdBy ?? null,
        action: 'inventory.adjust',
        entity: 'ProductVariant',
        entityId: updated.id,
        meta: {
          delta: params.delta,
          reason: params.reason,
          sku: updated.sku,
        },
      })
      .catch(() => {});
    return updated;
  }

  /**
   * Move available-to-promise units (onHand − reserved) between warehouses.
   * Reserved units stay at source. Optional activateTo makes dest the only origin.
   */
  async transfer(params: {
    fromWarehouseId: string;
    toWarehouseId: string;
    mode: 'all' | 'selected';
    lines?: { variantId: string; quantity: number }[];
    activateTo?: boolean;
    createdBy?: string;
  }) {
    if (params.fromWarehouseId === params.toWarehouseId) {
      throw new BadRequestException('Choose two different warehouses');
    }
    const [fromWh, toWh] = await Promise.all([
      this.prisma.warehouse.findUnique({
        where: { id: params.fromWarehouseId },
      }),
      this.prisma.warehouse.findUnique({
        where: { id: params.toWarehouseId },
      }),
    ]);
    if (!fromWh) throw new NotFoundException('Source warehouse not found');
    if (!toWh) throw new NotFoundException('Destination warehouse not found');

    const result = await this.prisma.$transaction(async (tx) => {
      type Move = { variantId: string; quantity: number; sku: string };
      let planned: Move[] = [];

      if (params.mode === 'all') {
        const levels = await tx.stockLevel.findMany({
          where: { warehouseId: params.fromWarehouseId },
          include: { variant: { select: { sku: true } } },
        });
        planned = levels
          .map((l) => ({
            variantId: l.variantId,
            quantity: l.onHand - l.reserved,
            sku: l.variant.sku,
          }))
          .filter((m) => m.quantity > 0);
      } else {
        if (!params.lines?.length) {
          throw new BadRequestException('Select at least one SKU');
        }
        for (const line of params.lines) {
          if (!Number.isInteger(line.quantity) || line.quantity < 1) {
            throw new BadRequestException('Quantity must be a positive integer');
          }
        }
        const ids = [...new Set(params.lines.map((l) => l.variantId))];
        const variants = await tx.productVariant.findMany({
          where: { id: { in: ids } },
          select: { id: true, sku: true },
        });
        const skuById = new Map(variants.map((v) => [v.id, v.sku]));
        for (const line of params.lines) {
          const sku = skuById.get(line.variantId);
          if (!sku) {
            throw new NotFoundException(`Variant ${line.variantId} not found`);
          }
          planned.push({
            variantId: line.variantId,
            quantity: line.quantity,
            sku,
          });
        }
      }

      if (!planned.length) {
        throw new BadRequestException(
          'No available stock to transfer (reserved units stay at source)',
        );
      }

      planned.sort((a, b) => a.variantId.localeCompare(b.variantId));
      const moved: Move[] = [];

      for (const m of planned) {
        await this.lockStockLevel(tx, params.fromWarehouseId, m.variantId);
        await this.lockStockLevel(tx, params.toWarehouseId, m.variantId);

        const src = await tx.stockLevel.findUnique({
          where: {
            warehouseId_variantId: {
              warehouseId: params.fromWarehouseId,
              variantId: m.variantId,
            },
          },
        });
        const atp = (src?.onHand ?? 0) - (src?.reserved ?? 0);
        if (m.quantity > atp) {
          throw new InsufficientStockException({
            sku: m.sku,
            need: m.quantity,
            available: atp,
          });
        }
        if (!src) continue;

        await tx.stockLevel.update({
          where: { id: src.id },
          data: { onHand: src.onHand - m.quantity },
        });

        const dest = await tx.stockLevel.findUnique({
          where: {
            warehouseId_variantId: {
              warehouseId: params.toWarehouseId,
              variantId: m.variantId,
            },
          },
        });
        if (!dest) {
          await tx.stockLevel.create({
            data: {
              warehouseId: params.toWarehouseId,
              variantId: m.variantId,
              onHand: m.quantity,
              reserved: 0,
              lowStockAt: src.lowStockAt,
            },
          });
        } else {
          await tx.stockLevel.update({
            where: { id: dest.id },
            data: { onHand: dest.onHand + m.quantity },
          });
        }

        await tx.inventoryAdjustment.createMany({
          data: [
            {
              variantId: m.variantId,
              warehouseId: params.fromWarehouseId,
              delta: -m.quantity,
              reason: 'transfer_out',
              note: `To ${toWh.code}`,
              createdBy: params.createdBy,
            },
            {
              variantId: m.variantId,
              warehouseId: params.toWarehouseId,
              delta: m.quantity,
              reason: 'transfer_in',
              note: `From ${fromWh.code}`,
              createdBy: params.createdBy,
            },
          ],
        });
        await this.syncVariantTotals(tx, m.variantId);
        moved.push(m);
      }

      let activated = false;
      if (params.activateTo) {
        await tx.warehouse.updateMany({
          where: { id: { not: params.toWarehouseId } },
          data: { isActive: false, isPrimary: false },
        });
        await tx.warehouse.update({
          where: { id: params.toWarehouseId },
          data: { isActive: true, isPrimary: true },
        });
        activated = true;
      }

      return {
        from: { id: fromWh.id, code: fromWh.code },
        to: { id: toWh.id, code: toWh.code },
        moved,
        units: moved.reduce((n, m) => n + m.quantity, 0),
        activated,
      };
    });

    void this.audit
      .record({
        actorId: params.createdBy ?? null,
        action: 'inventory.transfer',
        entity: 'Warehouse',
        entityId: params.toWarehouseId,
        meta: {
          from: result.from.code,
          to: result.to.code,
          units: result.units,
          skus: result.moved.length,
          activated: result.activated,
        },
      })
      .catch(() => {});

    return result;
  }

  async list(params?: {
    lowStockOnly?: boolean;
    q?: string;
    page?: number;
    pageSize?: number;
    sort?: 'name' | 'available_asc' | 'available_desc' | 'sku';
    warehouseId?: string;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 25));

    if (params?.warehouseId) {
      const warehouse = await this.prisma.warehouse.findUnique({
        where: { id: params.warehouseId },
        select: { id: true, code: true, name: true },
      });
      if (!warehouse) {
        throw new NotFoundException('Warehouse not found');
      }

      const variantWhere: Prisma.ProductVariantWhereInput = {};
      if (params.q?.trim()) {
        const q = params.q.trim();
        variantWhere.OR = [
          { sku: { contains: q, mode: 'insensitive' } },
          { product: { name: { contains: q, mode: 'insensitive' } } },
        ];
      }

      const [variants, levels] = await Promise.all([
        this.prisma.productVariant.findMany({
          where: variantWhere,
          include: {
            product: {
              select: {
                id: true,
                name: true,
                slug: true,
                status: true,
                isOriginal: true,
                images: {
                  orderBy: { sortOrder: 'asc' },
                  take: 1,
                  select: { url: true },
                },
              },
            },
          },
        }),
        this.prisma.stockLevel.findMany({
          where: { warehouseId: params.warehouseId },
          select: {
            id: true,
            variantId: true,
            onHand: true,
            reserved: true,
            lowStockAt: true,
          },
        }),
      ]);

      const levelByVariant = new Map(levels.map((l) => [l.variantId, l]));
      let rows = variants.map((v) => {
        const level = levelByVariant.get(v.id);
        const onHand = level?.onHand ?? 0;
        const reserved = level?.reserved ?? 0;
        const lowStockAt = level?.lowStockAt ?? v.lowStockAt;
        return {
          id: v.id,
          stockLevelId: level?.id ?? null,
          warehouseId: warehouse.id,
          warehouseCode: warehouse.code,
          warehouseName: warehouse.name,
          sku: v.sku,
          size: v.size,
          onHand,
          reserved,
          available: Math.max(0, onHand - reserved),
          lowStockAt,
          isLow: onHand - reserved <= lowStockAt,
          imageUrl: v.product.images[0]?.url ?? null,
          product: v.product,
        };
      });
      if (params.lowStockOnly) rows = rows.filter((r) => r.isLow);
      rows = this.sortRows(rows, params.sort);
      const total = rows.length;
      const items = rows.slice((page - 1) * pageSize, page * pageSize);
      return {
        items,
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    }

    const where: Prisma.ProductVariantWhereInput = {};
    if (params?.q?.trim()) {
      const q = params.q.trim();
      where.OR = [
        { sku: { contains: q, mode: 'insensitive' } },
        { product: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }
    const variants = await this.prisma.productVariant.findMany({
      where,
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            isOriginal: true,
            images: {
              orderBy: { sortOrder: 'asc' },
              take: 1,
              select: { url: true },
            },
          },
        },
      },
    });
    let rows = variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      size: v.size,
      onHand: v.onHand,
      reserved: v.reserved,
      available: Math.max(0, v.onHand - v.reserved),
      lowStockAt: v.lowStockAt,
      isLow: v.onHand - v.reserved <= v.lowStockAt,
      imageUrl: v.product.images[0]?.url ?? null,
      product: v.product,
    }));
    if (params?.lowStockOnly) rows = rows.filter((r) => r.isLow);
    rows = this.sortRows(rows, params?.sort);
    const total = rows.length;
    const items = rows.slice((page - 1) * pageSize, page * pageSize);
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  private sortRows<
    T extends {
      product: { name: string };
      available: number;
      sku: string;
      size?: string;
    },
  >(rows: T[], sort?: string): T[] {
    const sizeRank = (size?: string) => {
      const order = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
      const i = order.indexOf((size || '').toUpperCase());
      return i === -1 ? 99 : i;
    };
    const byNameSizeSku = (a: T, b: T) => {
      const byName = a.product.name.localeCompare(b.product.name);
      if (byName !== 0) return byName;
      const bySize = sizeRank(a.size) - sizeRank(b.size);
      if (bySize !== 0) return bySize;
      return a.sku.localeCompare(b.sku);
    };
    const copy = [...rows];
    switch (sort) {
      case 'available_asc':
        return copy.sort((a, b) => {
          const d = a.available - b.available;
          return d !== 0 ? d : byNameSizeSku(a, b);
        });
      case 'available_desc':
        return copy.sort((a, b) => {
          const d = b.available - a.available;
          return d !== 0 ? d : byNameSizeSku(a, b);
        });
      case 'sku':
        return copy.sort((a, b) => a.sku.localeCompare(b.sku));
      default:
        return copy.sort(byNameSizeSku);
    }
  }

  async listAdjustments(params?: {
    variantId?: string;
    warehouseId?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 25));
    const where: Prisma.InventoryAdjustmentWhereInput = {};
    if (params?.variantId) where.variantId = params.variantId;
    if (params?.warehouseId) where.warehouseId = params.warehouseId;
    const [total, items] = await Promise.all([
      this.prisma.inventoryAdjustment.count({ where }),
      this.prisma.inventoryAdjustment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          variant: {
            select: {
              sku: true,
              size: true,
              product: { select: { name: true } },
            },
          },
          warehouse: { select: { code: true, name: true } },
        },
      }),
    ]);
    return {
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      items: items.map((a) => ({
        id: a.id,
        variantId: a.variantId,
        warehouseId: a.warehouseId,
        warehouseCode: a.warehouse?.code ?? null,
        sku: a.variant.sku,
        size: a.variant.size,
        productName: a.variant.product.name,
        delta: a.delta,
        reason: a.reason,
        note: a.note,
        createdBy: a.createdBy,
        createdAt: a.createdAt,
      })),
    };
  }
}
