import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { InsufficientStockException } from '../../common/errors/commerce.exceptions';
import { AlertsService, AuditService } from '../alerts/alerts.service';
import { estimateDeliveryDays } from '../shipping/eta.util';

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
      const primary = warehouses.find((w) => w.isPrimary) ?? warehouses[0];
      return {
        warehouseId: primary.id,
        estimatedDays: estimateDeliveryDays(
          primary.pincode,
          params.destPincode || '',
        ),
      };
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
      if (level.reserved < line.quantity || level.onHand < line.quantity) {
        throw new BadRequestException(
          `Cannot commit stock for SKU ${level.variant.sku}`,
        );
      }
      await tx.stockLevel.update({
        where: { id: level.id },
        data: {
          reserved: { decrement: line.quantity },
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
  }) {
    const before = await this.prisma.productVariant.findUnique({
      where: { id: params.variantId },
    });
    const updated = await this.prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findUnique({
        where: { id: params.variantId },
      });
      if (!variant) throw new NotFoundException('Variant not found');

      let whId = params.warehouseId;
      if (!whId) {
        whId = (await this.getPrimaryWarehouseId(tx)) ?? undefined;
      }
      if (!whId) {
        throw new BadRequestException('warehouseId is required');
      }

      const level = await tx.stockLevel.upsert({
        where: {
          warehouseId_variantId: {
            warehouseId: whId,
            variantId: params.variantId,
          },
        },
        create: {
          warehouseId: whId,
          variantId: params.variantId,
          onHand: Math.max(0, params.delta),
          reserved: 0,
          lowStockAt: variant.lowStockAt,
        },
        update: {},
      });

      const next = level.onHand + params.delta;
      if (next < 0) {
        throw new BadRequestException('onHand cannot go below 0');
      }
      if (next < level.reserved) {
        throw new BadRequestException(
          `onHand (${next}) cannot be less than reserved (${level.reserved})`,
        );
      }

      await tx.stockLevel.update({
        where: { id: level.id },
        data: { onHand: next },
      });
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
      const where: Prisma.StockLevelWhereInput = {
        warehouseId: params.warehouseId,
      };
      if (params.q?.trim()) {
        const q = params.q.trim();
        where.OR = [
          { variant: { sku: { contains: q, mode: 'insensitive' } } },
          {
            variant: {
              product: { name: { contains: q, mode: 'insensitive' } },
            },
          },
        ];
      }
      const levels = await this.prisma.stockLevel.findMany({
        where,
        include: {
          variant: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  status: true,
                  images: {
                    orderBy: { sortOrder: 'asc' },
                    take: 1,
                    select: { url: true },
                  },
                },
              },
            },
          },
          warehouse: { select: { id: true, code: true, name: true } },
        },
      });
      let rows = levels.map((l) => ({
        id: l.variant.id,
        stockLevelId: l.id,
        warehouseId: l.warehouseId,
        warehouseCode: l.warehouse.code,
        warehouseName: l.warehouse.name,
        sku: l.variant.sku,
        size: l.variant.size,
        onHand: l.onHand,
        reserved: l.reserved,
        available: Math.max(0, l.onHand - l.reserved),
        lowStockAt: l.lowStockAt,
        isLow: l.onHand - l.reserved <= l.lowStockAt,
        imageUrl: l.variant.product.images[0]?.url ?? null,
        product: l.variant.product,
      }));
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
    T extends { product: { name: string }; available: number; sku: string },
  >(rows: T[], sort?: string): T[] {
    const copy = [...rows];
    switch (sort) {
      case 'available_asc':
        return copy.sort((a, b) => a.available - b.available);
      case 'available_desc':
        return copy.sort((a, b) => b.available - a.available);
      case 'sku':
        return copy.sort((a, b) => a.sku.localeCompare(b.sku));
      default:
        return copy.sort((a, b) =>
          a.product.name.localeCompare(b.product.name),
        );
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
