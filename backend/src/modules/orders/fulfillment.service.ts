import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  FulfillmentPackStatus,
  OrderStatus,
  Prisma,
  RefundStatus,
  RefundTicketSource,
  SupportTicketCategory,
  SupportTicketStatus,
  SupportTicketType,
  TicketMessageAuthor,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { NotificationsService } from '../notifications/notifications.service';
import { rollupOrderStatusFromPacks } from './order-status-rollup.util';
import {
  allocatePackRefund,
  formatRefundBreakupText,
  loadQualifyingProductIdsForRefund,
} from './pack-refund.util';
import { packLineShippableQty } from './pack-line.util';
import { remainingRefundablePaise } from './refund-remaining.util';
import { PromotionsService } from '../promotions/promotions.service';

type DeskStage = 'to_pick' | 'packing' | 'waybill' | 'ready' | 'out' | 'failed';

@Injectable()
export class FulfillmentService {
  private readonly logger = new Logger(FulfillmentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly notifications: NotificationsService,
    private readonly promotions: PromotionsService,
  ) {}

  private packLabel(sequence: number) {
    return `Pack ${String.fromCharCode(64 + sequence)}`;
  }

  private restoreCouponIfOrderUnfulfilled(
    order: {
      couponCode?: string | null;
      paidAt?: Date | null;
    },
    packs: { status: string }[],
    orderStatus: OrderStatus,
  ) {
    if (orderStatus !== OrderStatus.CANCELLED) return;
    void this.promotions
      .restoreUsageForUnfulfilledPaidOrder(order, packs)
      .catch((e) =>
        this.logger.warn(
          `Coupon restore skipped for ${order.couponCode}: ${
            e instanceof Error ? e.message : e
          }`,
        ),
      );
  }

  private async loadOrder(idOrNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
      include: {
        items: true,
        fulfillmentPacks: {
          include: {
            lines: { include: { orderItem: true } },
            warehouse: true,
            shipment: true,
            session: { include: { lines: true } },
          },
          orderBy: { sequence: 'asc' },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  private async loadPack(orderIdOrNumber: string, packId: string) {
    const order = await this.loadOrder(orderIdOrNumber);
    const pack = order.fulfillmentPacks.find((p) => p.id === packId);
    if (!pack) throw new NotFoundException('Pack not found on this order');
    return { order, pack };
  }

  private async ensureSession(
    orderId: string,
    packId: string,
    phase: 'PICKING' | 'PACKING',
  ) {
    const existing = await this.prisma.fulfillmentSession.findUnique({
      where: { packId },
      include: { lines: true },
    });
    if (existing) return existing;

    const pack = await this.prisma.fulfillmentPack.findUniqueOrThrow({
      where: { id: packId },
      include: { lines: true },
    });
    if (pack.orderId !== orderId) {
      throw new BadRequestException('Pack does not belong to this order');
    }

    return this.prisma.fulfillmentSession.create({
      data: {
        orderId,
        packId,
        phase,
        lines: {
          create: pack.lines.map((l) => ({ orderItemId: l.orderItemId })),
        },
      },
      include: { lines: true },
    });
  }

  private async applyOrderRollup(
    tx: Prisma.TransactionClient,
    orderId: string,
    note?: string,
  ) {
    const [order, packs] = await Promise.all([
      tx.order.findUniqueOrThrow({
        where: { id: orderId },
        select: { status: true },
      }),
      tx.fulfillmentPack.findMany({
        where: { orderId },
        select: { status: true },
      }),
    ]);
    const next = rollupOrderStatusFromPacks(packs, order.status);
    if (next === order.status) {
      if (note) {
        await tx.orderStatusEvent.create({
          data: { orderId, status: order.status, note },
        });
      }
      return next;
    }
    await tx.order.update({
      where: { id: orderId },
      data: { status: next },
    });
    await tx.orderStatusEvent.create({
      data: {
        orderId,
        status: next,
        note: note ?? `Status rollup → ${next}`,
      },
    });
    return next;
  }

  async getSession(orderIdOrNumber: string, packId: string) {
    const { order } = await this.loadPack(orderIdOrNumber, packId);
    const session = await this.prisma.fulfillmentSession.findUnique({
      where: { packId },
      include: {
        lines: true,
        pack: {
          select: {
            id: true,
            sequence: true,
            status: true,
            warehouseId: true,
          },
        },
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            items: {
              select: {
                id: true,
                productName: true,
                imageUrl: true,
                size: true,
                quantity: true,
              },
            },
          },
        },
      },
    });
    if (!session) {
      return {
        id: null,
        orderId: order.id,
        packId,
        phase: null,
        lines: [],
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          status: order.status,
          items: order.items.map((i) => ({
            id: i.id,
            productName: i.productName,
            imageUrl: i.imageUrl,
            size: i.size,
            quantity: i.quantity,
          })),
        },
      };
    }
    return session;
  }

  private assertNotCancelRequested(orderStatus: OrderStatus) {
    if (orderStatus === OrderStatus.CANCEL_REQUESTED) {
      throw new BadRequestException(
        'Customer requested cancellation — do not pick, pack, or label. Leave this for Support to confirm.',
      );
    }
    if (orderStatus === OrderStatus.CANCELLED) {
      throw new BadRequestException('Order is cancelled');
    }
  }

  /** New pick needs ops confirm; resume a PICKING pack even if the order is still PAID. */
  private assertPickAllowed(
    orderStatus: OrderStatus,
    packStatus: FulfillmentPackStatus,
  ) {
    this.assertNotCancelRequested(orderStatus);
    if (
      packStatus === FulfillmentPackStatus.EXCEPTION ||
      packStatus === FulfillmentPackStatus.CANCELLED
    ) {
      throw new BadRequestException('Cannot pick a failed pack');
    }
    const inProgress =
      orderStatus === OrderStatus.PAID ||
      orderStatus === OrderStatus.CONFIRMED ||
      orderStatus === OrderStatus.PARTIALLY_SHIPPED;
    if (packStatus === FulfillmentPackStatus.PICKING) {
      if (!inProgress) {
        throw new BadRequestException(
          'Order must be paid (or in progress) to continue picking',
        );
      }
      return;
    }
    if (
      orderStatus !== OrderStatus.CONFIRMED &&
      orderStatus !== OrderStatus.PARTIALLY_SHIPPED
    ) {
      throw new BadRequestException(
        'Confirm the order before starting pick',
      );
    }
  }

  async startPick(orderIdOrNumber: string, packId: string) {
    const { order, pack } = await this.loadPack(orderIdOrNumber, packId);
    if (
      pack.status !== FulfillmentPackStatus.PLANNED &&
      pack.status !== FulfillmentPackStatus.PICKING
    ) {
      throw new BadRequestException(
        `Pack is ${pack.status} — start pick only from PLANNED/PICKING`,
      );
    }
    this.assertPickAllowed(order.status, pack.status);
    if (!pack.warehouseId) {
      throw new BadRequestException('Pack has no warehouse');
    }

    await this.ensureSession(order.id, pack.id, 'PICKING');
    await this.prisma.$transaction(async (tx) => {
      await tx.fulfillmentPack.update({
        where: { id: pack.id },
        data: { status: FulfillmentPackStatus.PICKING },
      });
      await tx.fulfillmentSession.update({
        where: { packId: pack.id },
        data: { phase: 'PICKING' },
      });
      await this.applyOrderRollup(tx, order.id, `${this.packLabel(pack.sequence)} pick started`);
    });
    return this.getSession(order.id, pack.id);
  }

  async pickLine(
    orderIdOrNumber: string,
    packId: string,
    itemId: string,
    qty?: number,
  ) {
    const { order, pack } = await this.loadPack(orderIdOrNumber, packId);
    const packLine = pack.lines.find((l) => l.orderItemId === itemId);
    if (!packLine) {
      throw new NotFoundException('Item is not on this pack');
    }
    const expectedQty = packLineShippableQty(packLine);
    if (expectedQty < 1) {
      throw new BadRequestException('This line was short-picked and will not ship');
    }
    const session = await this.ensureSession(order.id, pack.id, 'PICKING');
    if (session.phase !== 'PICKING') {
      throw new BadRequestException('Session is not in picking phase');
    }
    if (
      pack.status !== FulfillmentPackStatus.PICKING &&
      pack.status !== FulfillmentPackStatus.PLANNED
    ) {
      throw new BadRequestException('Pack is not in pick stage');
    }
    this.assertPickAllowed(order.status, pack.status);
    if (pack.status === FulfillmentPackStatus.PLANNED) {
      await this.prisma.fulfillmentPack.update({
        where: { id: pack.id },
        data: { status: FulfillmentPackStatus.PICKING },
      });
    }

    const line = session.lines.find((l) => l.orderItemId === itemId);
    if (!line) throw new NotFoundException('Fulfillment line not found');
    const nextQty = qty ?? expectedQty;
    if (nextQty < 0 || nextQty > expectedQty) {
      throw new BadRequestException('Invalid pick quantity');
    }
    await this.prisma.fulfillmentLineProgress.update({
      where: { id: line.id },
      data: {
        pickedQty: nextQty,
        pickedAt: nextQty > 0 ? new Date() : null,
      },
    });

    // Clear staged fail when this pack is fully picked
    if (nextQty >= expectedQty && pack.failIntentAt) {
      const refreshed = await this.prisma.fulfillmentLineProgress.findMany({
        where: { sessionId: session.id },
      });
      const allPicked = pack.lines.every((pl) => {
        const prog = refreshed.find((r) => r.orderItemId === pl.orderItemId);
        return (prog?.pickedQty ?? 0) >= packLineShippableQty(pl);
      });
      if (allPicked) {
        await this.prisma.fulfillmentPack.update({
          where: { id: pack.id },
          data: {
            failIntentReason: null,
            failIntentRestock: Prisma.DbNull,
            failIntentAt: null,
          },
        });
      }
    }

    return this.getSession(order.id, pack.id);
  }

  async completePick(orderIdOrNumber: string, packId: string) {
    const { order, pack } = await this.loadPack(orderIdOrNumber, packId);
    this.assertNotCancelRequested(order.status);
    const session = pack.session;
    if (!session || session.phase !== 'PICKING') {
      throw new BadRequestException('Start picking first');
    }
    if (
      pack.status === FulfillmentPackStatus.EXCEPTION ||
      pack.status === FulfillmentPackStatus.CANCELLED
    ) {
      throw new BadRequestException('Pack already failed');
    }

    const remainingShippable = pack.lines.reduce(
      (s, pl) => s + packLineShippableQty(pl),
      0,
    );
    if (remainingShippable < 1) {
      await this.failPack({
        orderIdOrNumber: order.id,
        packId: pack.id,
        reason: pack.failIntentReason ?? 'No remaining units to ship on this pack',
      });
      return this.getSession(order.id, pack.id);
    }

    const staged = pack.failIntentAt != null;
    if (!staged) {
      const incomplete = pack.lines.filter((pl) => {
        const need = packLineShippableQty(pl);
        if (need < 1) return false;
        const line = session.lines.find((l) => l.orderItemId === pl.orderItemId);
        return !line || line.pickedQty < need;
      });
      if (incomplete.length > 0) {
        throw new BadRequestException(
          `Pick all open lines on this pack before completing (${incomplete.length} remaining). Short-pick missing SKUs, or Fail this pack if nothing should ship.`,
        );
      }
    }

    if (staged) {
      const restock = Array.isArray(pack.failIntentRestock)
        ? (pack.failIntentRestock as { orderItemId: string; quantity: number }[])
        : undefined;
      await this.failPack({
        orderIdOrNumber: order.id,
        packId: pack.id,
        reason: pack.failIntentReason ?? undefined,
        restock,
      });
      return this.getSession(order.id, pack.id);
    }

    const label = this.packLabel(pack.sequence);
    await this.prisma.$transaction(async (tx) => {
      await tx.fulfillmentSession.update({
        where: { id: session.id },
        data: { phase: 'PACKING' },
      });
      await tx.fulfillmentPack.update({
        where: { id: pack.id },
        data: { status: FulfillmentPackStatus.PACKING },
      });
      await this.applyOrderRollup(tx, order.id, `${label} pick complete`);
    });
    return this.getSession(order.id, pack.id);
  }

  /** Stage a pack fail during pick — no restock/refund until complete pick. */
  async stageFailIntent(params: {
    orderIdOrNumber: string;
    packId: string;
    reason?: string;
    restock?: { orderItemId: string; quantity: number }[];
  }) {
    const reason =
      params.reason?.trim() ||
      'Pack cannot be delivered from this warehouse';
    if (reason.length < 3) {
      throw new BadRequestException('Reason must be at least 3 characters');
    }

    const { order, pack } = await this.loadPack(
      params.orderIdOrNumber,
      params.packId,
    );
    this.assertNotCancelRequested(order.status);
    const session = pack.session;
    if (!session || session.phase !== 'PICKING') {
      throw new BadRequestException(
        'Stage Can’t pick only during pick — use Fail pack after pick is complete',
      );
    }
    if (
      pack.status === FulfillmentPackStatus.EXCEPTION ||
      pack.status === FulfillmentPackStatus.CANCELLED
    ) {
      throw new BadRequestException('Pack already failed');
    }
    if (
      pack.status === FulfillmentPackStatus.SHIPPED ||
      pack.status === FulfillmentPackStatus.DELIVERED
    ) {
      throw new BadRequestException('Cannot stage fail on a shipped pack');
    }

    const restockByItem = new Map(
      (params.restock ?? []).map((r) => [r.orderItemId, r.quantity]),
    );
    const restockPayload: { orderItemId: string; quantity: number }[] = [];
    for (const l of pack.lines) {
      const remaining = packLineShippableQty(l);
      const requested = restockByItem.has(l.orderItemId)
        ? restockByItem.get(l.orderItemId)!
        : remaining;
      if (!Number.isInteger(requested) || requested < 0 || requested > remaining) {
        throw new BadRequestException(
          `Restock qty for ${l.orderItem.productName} must be an integer 0–${remaining}`,
        );
      }
      restockPayload.push({
        orderItemId: l.orderItemId,
        quantity: requested,
      });
    }

    const updated = await this.prisma.fulfillmentPack.update({
      where: { id: pack.id },
      data: {
        failIntentReason: reason.slice(0, 500),
        failIntentRestock: restockPayload,
        failIntentAt: new Date(),
      },
    });

    return {
      packId: updated.id,
      packLabel: this.packLabel(pack.sequence),
      staged: true,
      failIntentReason: updated.failIntentReason,
      failIntentAt: updated.failIntentAt?.toISOString() ?? null,
    };
  }

  async clearFailIntent(params: {
    orderIdOrNumber: string;
    packId: string;
  }) {
    const { pack } = await this.loadPack(
      params.orderIdOrNumber,
      params.packId,
    );

    await this.prisma.fulfillmentPack.update({
      where: { id: pack.id },
      data: {
        failIntentReason: null,
        failIntentRestock: Prisma.DbNull,
        failIntentAt: null,
      },
    });

    return {
      packId: pack.id,
      packLabel: this.packLabel(pack.sequence),
      staged: false,
    };
  }

  async startPack(orderIdOrNumber: string, packId: string) {
    const { order, pack } = await this.loadPack(orderIdOrNumber, packId);
    this.assertNotCancelRequested(order.status);
    if (
      pack.status !== FulfillmentPackStatus.PACKING &&
      pack.status !== FulfillmentPackStatus.PICKING
    ) {
      // Allow resume when already PACKING; block if still PLANNED
      if (pack.status === FulfillmentPackStatus.PLANNED) {
        throw new BadRequestException('Complete picking first');
      }
    }
    let session = pack.session;
    if (!session) {
      session = await this.ensureSession(order.id, pack.id, 'PACKING');
    }
    if (session.phase === 'PICKING') {
      throw new BadRequestException('Complete picking first');
    }
    if (pack.status !== FulfillmentPackStatus.PACKING) {
      await this.prisma.fulfillmentPack.update({
        where: { id: pack.id },
        data: { status: FulfillmentPackStatus.PACKING },
      });
    }
    await this.prisma.fulfillmentSession.update({
      where: { id: session.id },
      data: { phase: 'PACKING' },
    });
    return this.getSession(order.id, pack.id);
  }

  async packLine(
    orderIdOrNumber: string,
    packId: string,
    itemId: string,
    qty?: number,
  ) {
    const { order, pack } = await this.loadPack(orderIdOrNumber, packId);
    this.assertNotCancelRequested(order.status);
    const packLine = pack.lines.find((l) => l.orderItemId === itemId);
    if (!packLine) throw new NotFoundException('Item is not on this pack');
    const session = pack.session;
    if (!session || session.phase !== 'PACKING') {
      throw new BadRequestException('Start packing first');
    }
    const line = session.lines.find((l) => l.orderItemId === itemId);
    if (!line) throw new NotFoundException('Fulfillment line not found');
    if (packLineShippableQty(packLine) < 1) {
      throw new BadRequestException(
        'This line was short-picked and will not ship',
      );
    }
    if (line.pickedQty < 1) {
      throw new BadRequestException(
        'This line was not picked. Pick it, or short-pick the line if stock is missing.',
      );
    }
    const nextQty = qty ?? line.pickedQty;
    if (nextQty < 0 || nextQty > line.pickedQty) {
      throw new BadRequestException(
        `Invalid pack quantity (picked ${line.pickedQty})`,
      );
    }
    await this.prisma.fulfillmentLineProgress.update({
      where: { id: line.id },
      data: {
        packedQty: nextQty,
        packedAt: nextQty > 0 ? new Date() : null,
      },
    });
    return this.getSession(order.id, pack.id);
  }

  async completePack(
    orderIdOrNumber: string,
    packId: string,
    opts?: { allowIncomplete?: boolean },
  ) {
    const { order, pack } = await this.loadPack(orderIdOrNumber, packId);
    this.assertNotCancelRequested(order.status);
    const session = pack.session;
    if (!session || session.phase !== 'PACKING') {
      throw new BadRequestException('Start packing first');
    }

    const unfinishedPicked: string[] = [];
    const blockedUnpicked: string[] = [];
    for (const pl of pack.lines) {
      if (packLineShippableQty(pl) < 1) continue;
      const line = session.lines.find((l) => l.orderItemId === pl.orderItemId);
      const picked = line?.pickedQty ?? 0;
      if (picked < 1) {
        blockedUnpicked.push(pl.orderItem.productName);
        continue;
      }
      if (!line || line.packedQty < picked) {
        unfinishedPicked.push(pl.orderItem.productName);
      }
    }
    if (unfinishedPicked.length) {
      throw new BadRequestException(
        `Pack all picked lines first (${unfinishedPicked.length} remaining)`,
      );
    }
    if (blockedUnpicked.length && !opts?.allowIncomplete) {
      throw new BadRequestException(
        `Unpicked lines still open: ${blockedUnpicked.slice(0, 3).join(', ')}${blockedUnpicked.length > 3 ? '…' : ''}. Short-pick missing SKUs, or Fail this pack if nothing should ship.`,
      );
    }

    const label = this.packLabel(pack.sequence);
    const note =
      blockedUnpicked.length > 0
        ? `${label} pack complete (partial)`
        : `${label} pack complete`;

    await this.prisma.$transaction(async (tx) => {
      await tx.fulfillmentSession.update({
        where: { id: session.id },
        data: { phase: 'DONE' },
      });
      await tx.fulfillmentPack.update({
        where: { id: pack.id },
        data: { status: FulfillmentPackStatus.PACKED },
      });
      await this.applyOrderRollup(tx, order.id, note);
    });
    return this.getSession(order.id, pack.id);
  }

  /**
   * Drop units on one pack line. Remaining qty stays on the same pack / AWB.
   * If nothing shippable is left, the pack is marked EXCEPTION (same as fail pack).
   */
  async shortPick(params: {
    orderIdOrNumber: string;
    packId: string;
    orderItemId: string;
    quantity?: number;
    reason?: string;
    /** Units to put back on hand (0…short qty). Default = short qty. */
    restockQty?: number;
    staffUserId?: string;
  }) {
    const reason =
      params.reason?.trim() ||
      'Item unavailable at pick — remaining units still ship';
    if (reason.length < 3) {
      throw new BadRequestException('Reason must be at least 3 characters');
    }

    const order = await this.prisma.order.findFirst({
      where: {
        OR: [
          { id: params.orderIdOrNumber },
          { orderNumber: params.orderIdOrNumber },
        ],
      },
      include: {
        items: true,
        fulfillmentPacks: {
          include: {
            warehouse: true,
            lines: { include: { orderItem: true } },
            shipment: true,
            session: { include: { lines: true } },
          },
          orderBy: { sequence: 'asc' },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    this.assertNotCancelRequested(order.status);
    if (
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.PENDING_PAYMENT ||
      order.status === OrderStatus.FAILED_PAYMENT
    ) {
      throw new BadRequestException(
        `Cannot short-pick on order status ${order.status}`,
      );
    }

    let userId = order.userId;
    if (!userId) {
      const byEmail = await this.prisma.user.findFirst({
        where: { email: { equals: order.email, mode: 'insensitive' } },
        select: { id: true },
      });
      userId = byEmail?.id ?? null;
    }
    if (!userId) {
      throw new BadRequestException(
        'Order has no customer account — cannot open refund ticket. Link the order to a user first.',
      );
    }

    const pack = order.fulfillmentPacks.find((p) => p.id === params.packId);
    if (!pack) throw new NotFoundException('Pack not found on this order');
    if (
      pack.status === FulfillmentPackStatus.EXCEPTION ||
      pack.status === FulfillmentPackStatus.CANCELLED
    ) {
      throw new BadRequestException('Pack already marked failed');
    }
    if (
      pack.status === FulfillmentPackStatus.SHIPPED ||
      pack.status === FulfillmentPackStatus.DELIVERED ||
      pack.status === FulfillmentPackStatus.PACKED ||
      pack.status === FulfillmentPackStatus.LABELLED
    ) {
      throw new BadRequestException(
        'Cannot short-pick after the pack is packed or labelled — fail the pack, or use return / RTO',
      );
    }

    const packLine = pack.lines.find(
      (l) => l.orderItemId === params.orderItemId,
    );
    if (!packLine) throw new NotFoundException('Item is not on this pack');

    const remainingOnLine = packLineShippableQty(packLine);
    if (remainingOnLine < 1) {
      throw new BadRequestException('This line has no remaining units to short');
    }
    const shortQty =
      params.quantity == null ? remainingOnLine : params.quantity;
    if (!Number.isInteger(shortQty) || shortQty < 1 || shortQty > remainingOnLine) {
      throw new BadRequestException(
        `Short qty must be an integer 1–${remainingOnLine}`,
      );
    }
    const restockQty =
      params.restockQty == null ? shortQty : params.restockQty;
    if (
      !Number.isInteger(restockQty) ||
      restockQty < 0 ||
      restockQty > shortQty
    ) {
      throw new BadRequestException(
        `Restock qty must be an integer 0–${shortQty}`,
      );
    }

    const remainingAfter =
      pack.lines.reduce((s, l) => s + packLineShippableQty(l), 0) - shortQty;
    const packDead = remainingAfter < 1;
    const packLabel = this.packLabel(pack.sequence);

    const orderMerchandisePaise = order.items.reduce(
      (s, i) => s + i.unitPaise * i.quantity,
      0,
    );
    const cartProductIds = order.items
      .map((i) => i.productId)
      .filter((id): id is string => Boolean(id));
    const qualifyingProductIds = await loadQualifyingProductIdsForRefund(
      this.prisma,
      order.couponCode,
      cartProductIds,
    );
    const breakup = allocatePackRefund({
      packLabel: packDead ? packLabel : `${packLabel} · short pick`,
      couponCode: order.couponCode,
      orderDiscountPaise: order.discountPaise,
      orderMerchandisePaise,
      shippingPaise: packDead ? pack.shippingPaise : 0,
      lines: [
        {
          productName: packLine.orderItem.productName,
          size: packLine.orderItem.size,
          quantity: shortQty,
          unitPaise: packLine.orderItem.unitPaise,
          productId: packLine.orderItem.productId,
        },
      ],
      orderLines: order.items.map((i) => ({
        productId: i.productId,
        unitPaise: i.unitPaise,
        quantity: i.quantity,
      })),
      qualifyingProductIds,
    });
    const refundTickets = await this.prisma.supportTicket.findMany({
      where: { orderId: order.id },
      select: {
        id: true,
        type: true,
        status: true,
        refundAmountPaise: true,
        razorpayRefundId: true,
      },
    });
    const remaining = remainingRefundablePaise(order.totalPaise, refundTickets);
    const cappedRefund = Math.min(breakup.totalPaise, remaining);
    const breakupForStore =
      cappedRefund === breakup.totalPaise
        ? breakup
        : { ...breakup, totalPaise: cappedRefund };
    const openRefund = cappedRefund > 0;

    const nextFailedQty = packLine.failedQty + shortQty;
    const failReason = reason.slice(0, 500);
    const result = await this.prisma.$transaction(async (tx) => {
      if (restockQty > 0 && packLine.orderItem.variantId) {
        await this.inventory.restock(
          tx,
          [
            {
              variantId: packLine.orderItem.variantId as string,
              quantity: restockQty,
            },
          ],
          pack.warehouseId,
        );
      }

      await tx.packLine.update({
        where: { id: packLine.id },
        data: {
          failedQty: nextFailedQty,
          failReason,
        },
      });

      const session = pack.session;
      if (session) {
        const progress = session.lines.find(
          (l) => l.orderItemId === packLine.orderItemId,
        );
        if (progress) {
          const cap = packLine.quantity - nextFailedQty;
          const pickedQty = Math.min(progress.pickedQty, cap);
          const packedQty = Math.min(progress.packedQty, pickedQty);
          await tx.fulfillmentLineProgress.update({
            where: { id: progress.id },
            data: {
              pickedQty,
              pickedAt: pickedQty > 0 ? progress.pickedAt : null,
              packedQty,
              packedAt: packedQty > 0 ? progress.packedAt : null,
            },
          });
        }
      }

      let ticketNumber: string | null = null;
      if (openRefund) {
        ticketNumber = await this.nextTicketNumber(tx, order.orderNumber);
        const refundTicket = await tx.supportTicket.create({
          data: {
            ticketNumber,
            userId,
            orderId: order.id,
            type: SupportTicketType.REFUND_REQUEST,
            category: SupportTicketCategory.DELIVERY_ISSUE,
            message: packDead
              ? `${packLabel} undeliverable after short pick (${pack.warehouse.code}): ${reason}`
              : `${packLabel} short pick ${packLine.orderItem.productName} · ${packLine.orderItem.size} ×${shortQty} (${pack.warehouse.code}): ${reason}`,
            status: SupportTicketStatus.OPEN,
            refundAmountPaise: cappedRefund,
            refundBreakupJson:
              breakupForStore as unknown as Prisma.InputJsonValue,
            refundSource: RefundTicketSource.SHORT_PICK,
            marketId: order.marketId,
          },
        });
        await tx.supportTicketMessage.create({
          data: {
            ticketId: refundTicket.id,
            authorKind: TicketMessageAuthor.SYSTEM,
            authorUserId: null,
            body: packDead
              ? `Ops short-picked the last units on ${packLabel} at ${pack.warehouse.code}. Restock ${restockQty}/${shortQty}. Pack EXCEPTION. Refund ${formatRefundBreakupText(breakupForStore)} awaiting Finance approval.`
              : `Ops short-picked ${packLine.orderItem.productName} · ${packLine.orderItem.size} ×${shortQty} on ${packLabel}. Restock ${restockQty}/${shortQty}. Remaining units stay on this pack / AWB. Refund ${formatRefundBreakupText(breakupForStore)} awaiting Finance approval.`,
          },
        });
      }

      const nextRefundTotal =
        (order.refundStatus === RefundStatus.NONE
          ? 0
          : order.refundAmountPaise ?? 0) + (openRefund ? cappedRefund : 0);

      if (packDead) {
        await tx.fulfillmentPack.update({
          where: { id: pack.id },
          data: {
            status: FulfillmentPackStatus.EXCEPTION,
            exceptionNote: failReason,
            failIntentReason: null,
            failIntentRestock: Prisma.DbNull,
            failIntentAt: null,
          },
        });
        const packs = await tx.fulfillmentPack.findMany({
          where: { orderId: order.id },
          select: { status: true },
        });
        const nextStatus = rollupOrderStatusFromPacks(packs, order.status);
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: nextStatus,
            ...(openRefund
              ? {
                  refundStatus: RefundStatus.PENDING,
                  refundAmountPaise: nextRefundTotal,
                }
              : {}),
          },
        });
        await tx.orderStatusEvent.create({
          data: {
            orderId: order.id,
            status: nextStatus,
            note: openRefund
              ? `${packLabel} EXCEPTION after short pick · refund ${formatRefundBreakupText(breakupForStore)} · ticket ${ticketNumber}`
              : `${packLabel} EXCEPTION after short pick · no refund due`,
          },
        });
        return {
          refundTicketNumber: ticketNumber,
          refundAmountPaise: openRefund ? cappedRefund : 0,
          refundBreakup: breakupForStore,
          orderStatus: nextStatus,
          packStatus: FulfillmentPackStatus.EXCEPTION,
        };
      }

      await tx.fulfillmentPack.update({
        where: { id: pack.id },
        data: {
          failIntentReason: null,
          failIntentRestock: Prisma.DbNull,
          failIntentAt: null,
        },
      });
      await tx.order.update({
        where: { id: order.id },
        data: openRefund
          ? {
              refundStatus: RefundStatus.PENDING,
              refundAmountPaise: nextRefundTotal,
            }
          : {},
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          status: order.status,
          note: `${packLabel} short pick ${packLine.orderItem.productName} · ${packLine.orderItem.size} ×${shortQty}${
            openRefund
              ? ` · refund ${formatRefundBreakupText(breakupForStore)} · ticket ${ticketNumber}`
              : ' · no refund due'
          }`,
        },
      });
      return {
        refundTicketNumber: ticketNumber,
        refundAmountPaise: openRefund ? cappedRefund : 0,
        refundBreakup: breakupForStore,
        orderStatus: order.status,
        packStatus: pack.status,
      };
    });

    this.restoreCouponIfOrderUnfulfilled(order, [], result.orderStatus);

    if (order.email) {
      void this.notifications
        .sendOrderCouldntShip({
          email: order.email,
          orderNumber: order.orderNumber,
          kind: packDead ? 'pack_fail' : 'short_pick',
          packLabel,
          items: [
            {
              productName: packLine.orderItem.productName,
              size: packLine.orderItem.size,
              quantity: shortQty,
              unitPaise: packLine.orderItem.unitPaise,
              imageUrl: packLine.orderItem.imageUrl,
            },
          ],
        })
        .catch((e) =>
          this.logger.warn(
            `Couldn’t-ship email failed for ${order.orderNumber}: ${(e as Error).message}`,
          ),
        );
    }

    const session = await this.getSession(order.id, pack.id);
    return {
      packId: pack.id,
      packLabel,
      orderItemId: packLine.orderItemId,
      shortQty,
      remainingShippable: remainingAfter,
      restocked: restockQty > 0,
      ...result,
      session,
    };
  }

  /**
   * Mark a pack undeliverable: restock warehouse inventory, open refund ticket,
   * notify customer. Remaining packs continue.
   */
  async failPack(params: {
    orderIdOrNumber: string;
    packId: string;
    reason?: string;
    /** Units to put back on hand per remaining shippable line (0…remaining). Default = remaining. */
    restock?: { orderItemId: string; quantity: number }[];
    staffUserId?: string;
  }) {
    const reason =
      params.reason?.trim() ||
      'Pack cannot be delivered from this warehouse';
    if (reason.length < 3) {
      throw new BadRequestException('Reason must be at least 3 characters');
    }

    const order = await this.prisma.order.findFirst({
      where: {
        OR: [
          { id: params.orderIdOrNumber },
          { orderNumber: params.orderIdOrNumber },
        ],
      },
      include: {
        items: true,
        fulfillmentPacks: {
          include: {
            warehouse: true,
            lines: { include: { orderItem: true } },
            shipment: true,
          },
          orderBy: { sequence: 'asc' },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    this.assertNotCancelRequested(order.status);
    if (
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.PENDING_PAYMENT ||
      order.status === OrderStatus.FAILED_PAYMENT
    ) {
      throw new BadRequestException(
        `Cannot fail a pack on order status ${order.status}`,
      );
    }

    let userId = order.userId;
    if (!userId) {
      const byEmail = await this.prisma.user.findFirst({
        where: { email: { equals: order.email, mode: 'insensitive' } },
        select: { id: true },
      });
      userId = byEmail?.id ?? null;
    }
    if (!userId) {
      throw new BadRequestException(
        'Order has no customer account — cannot open refund ticket. Link the order to a user first.',
      );
    }

    const pack = order.fulfillmentPacks.find((p) => p.id === params.packId);
    if (!pack) throw new NotFoundException('Pack not found on this order');
    if (
      pack.status === FulfillmentPackStatus.EXCEPTION ||
      pack.status === FulfillmentPackStatus.CANCELLED
    ) {
      throw new BadRequestException('Pack already marked failed');
    }
    if (
      pack.status === FulfillmentPackStatus.SHIPPED ||
      pack.status === FulfillmentPackStatus.DELIVERED
    ) {
      throw new BadRequestException(
        'Cannot fail a pack that has already shipped — use return / RTO flow',
      );
    }

    const restockByItem = new Map(
      (params.restock ?? []).map((r) => [r.orderItemId, r.quantity]),
    );
    const stockLines: { variantId: string; quantity: number }[] = [];
    const restockSummary: string[] = [];
    for (const l of pack.lines) {
      const remaining = packLineShippableQty(l);
      const requested = restockByItem.has(l.orderItemId)
        ? restockByItem.get(l.orderItemId)!
        : remaining;
      if (!Number.isInteger(requested) || requested < 0 || requested > remaining) {
        throw new BadRequestException(
          `Restock qty for ${l.orderItem.productName} must be an integer 0–${remaining}`,
        );
      }
      const shrink = remaining - requested;
      const alreadyShort = l.failedQty ?? 0;
      restockSummary.push(
        `${l.orderItem.productName} · ${l.orderItem.size}: restock ${requested}/${remaining}${
          alreadyShort > 0 ? ` · already short ${alreadyShort}` : ''
        }${shrink > 0 ? ` · shrink ${shrink}` : ''}`,
      );
      if (requested > 0 && l.orderItem.variantId) {
        stockLines.push({
          variantId: l.orderItem.variantId as string,
          quantity: requested,
        });
      }
    }

    const orderMerchandisePaise = order.items.reduce(
      (s, i) => s + i.unitPaise * i.quantity,
      0,
    );
    const cartProductIds = order.items
      .map((i) => i.productId)
      .filter((id): id is string => Boolean(id));
    const qualifyingProductIds = await loadQualifyingProductIdsForRefund(
      this.prisma,
      order.couponCode,
      cartProductIds,
    );
    const packLabel = this.packLabel(pack.sequence);
    const breakup = allocatePackRefund({
      packLabel,
      couponCode: order.couponCode,
      orderDiscountPaise: order.discountPaise,
      orderMerchandisePaise,
      shippingPaise: pack.shippingPaise,
      lines: pack.lines
        .map((l) => ({
          productName: l.orderItem.productName,
          size: l.orderItem.size,
          quantity: packLineShippableQty(l),
          unitPaise: l.orderItem.unitPaise,
          productId: l.orderItem.productId,
        }))
        .filter((l) => l.quantity > 0),
      orderLines: order.items.map((i) => ({
        productId: i.productId,
        unitPaise: i.unitPaise,
        quantity: i.quantity,
      })),
      qualifyingProductIds,
    });
    const refundTickets = await this.prisma.supportTicket.findMany({
      where: { orderId: order.id },
      select: {
        id: true,
        type: true,
        status: true,
        refundAmountPaise: true,
        razorpayRefundId: true,
      },
    });
    const remaining = remainingRefundablePaise(
      order.totalPaise,
      refundTickets,
    );
    const cappedRefund = Math.min(breakup.totalPaise, remaining);
    const breakupForStore =
      cappedRefund === breakup.totalPaise
        ? breakup
        : { ...breakup, totalPaise: cappedRefund };

    const openRefund = cappedRefund > 0;

    const result = await this.prisma.$transaction(async (tx) => {
      if (stockLines.length) {
        await this.inventory.restock(tx, stockLines, pack.warehouseId);
      }

      await tx.fulfillmentPack.update({
        where: { id: pack.id },
        data: {
          status: FulfillmentPackStatus.EXCEPTION,
          exceptionNote: reason.slice(0, 500),
          failIntentReason: null,
          failIntentRestock: Prisma.DbNull,
          failIntentAt: null,
        },
      });

      let ticketNumber: string | null = null;
      if (openRefund) {
        ticketNumber = await this.nextTicketNumber(tx, order.orderNumber);
        const refundTicket = await tx.supportTicket.create({
          data: {
            ticketNumber,
            userId,
            orderId: order.id,
            type: SupportTicketType.REFUND_REQUEST,
            category: SupportTicketCategory.DELIVERY_ISSUE,
            message: `${packLabel} undeliverable (${pack.warehouse.code}): ${reason}`,
            status: SupportTicketStatus.OPEN,
            refundAmountPaise: cappedRefund,
            refundBreakupJson: breakupForStore as unknown as Prisma.InputJsonValue,
            refundSource: RefundTicketSource.PACK_FAIL,
            marketId: order.marketId,
          },
        });
        await tx.supportTicketMessage.create({
          data: {
            ticketId: refundTicket.id,
            authorKind: TicketMessageAuthor.SYSTEM,
            authorUserId: null,
            body: `Ops marked ${packLabel} EXCEPTION at ${pack.warehouse.code}. Restock: ${restockSummary.join('; ')}. Refund ${formatRefundBreakupText(breakupForStore)} awaiting Finance approval.`,
          },
        });
      }

      const nextRefundTotal =
        (order.refundStatus === RefundStatus.NONE
          ? 0
          : order.refundAmountPaise ?? 0) + (openRefund ? cappedRefund : 0);

      const packs = await tx.fulfillmentPack.findMany({
        where: { orderId: order.id },
        select: { status: true },
      });
      const nextStatus = rollupOrderStatusFromPacks(packs, order.status);

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: nextStatus,
          ...(openRefund
            ? {
                refundStatus: RefundStatus.PENDING,
                refundAmountPaise: nextRefundTotal,
              }
            : {}),
        },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          status: nextStatus,
          note: openRefund
            ? `${packLabel} EXCEPTION · restocked · refund ${formatRefundBreakupText(breakupForStore)} · ticket ${ticketNumber}`
            : `${packLabel} EXCEPTION · restocked · no refund due`,
        },
      });

      return {
        refundTicketNumber: ticketNumber,
        refundAmountPaise: openRefund ? cappedRefund : 0,
        refundBreakup: breakupForStore,
        orderStatus: nextStatus,
        restockSummary,
      };
    });

    this.restoreCouponIfOrderUnfulfilled(order, [], result.orderStatus);

    if (order.email) {
      void this.notifications
        .sendOrderCouldntShip({
          email: order.email,
          orderNumber: order.orderNumber,
          kind: 'pack_fail',
          packLabel,
        })
        .catch((e) =>
          this.logger.warn(
            `Couldn’t-ship email failed for ${order.orderNumber}: ${(e as Error).message}`,
          ),
        );
    }

    return {
      packId: pack.id,
      packLabel,
      status: FulfillmentPackStatus.EXCEPTION,
      exceptionNote: reason,
      restocked: stockLines.length > 0,
      ...result,
    };
  }

  async listDesk(params: {
    stage: DeskStage;
    warehouseId?: string;
    q?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
    const q = params.q?.trim();

    const statusFilter: Prisma.FulfillmentPackWhereInput = (() => {
      switch (params.stage) {
        case 'to_pick':
          return {
            status: {
              in: [FulfillmentPackStatus.PLANNED, FulfillmentPackStatus.PICKING],
            },
          };
        case 'packing':
          return { status: FulfillmentPackStatus.PACKING };
        case 'waybill':
          return {
            status: FulfillmentPackStatus.PACKED,
            awbCode: null,
          };
        case 'ready':
          return { status: FulfillmentPackStatus.LABELLED };
        case 'out':
          return {
            status: FulfillmentPackStatus.SHIPPED,
          };
        case 'failed':
          return {
            status: {
              in: [
                FulfillmentPackStatus.EXCEPTION,
                FulfillmentPackStatus.CANCELLED,
              ],
            },
          };
        default:
          return {};
      }
    })();

    const where: Prisma.FulfillmentPackWhereInput = {
      ...statusFilter,
      ...(params.warehouseId ? { warehouseId: params.warehouseId } : {}),
      order: {
        status: {
          notIn:
            params.stage === 'failed'
              ? [OrderStatus.PENDING_PAYMENT, OrderStatus.FAILED_PAYMENT]
              : [
                  OrderStatus.PENDING_PAYMENT,
                  OrderStatus.FAILED_PAYMENT,
                  OrderStatus.CANCELLED,
                  OrderStatus.CANCEL_REQUESTED,
                ],
        },
        ...(q
          ? {
              OR: [
                { orderNumber: { contains: q, mode: 'insensitive' } },
                { shippingName: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
    };

    const [total, packs] = await Promise.all([
      this.prisma.fulfillmentPack.count({ where }),
      this.prisma.fulfillmentPack.findMany({
        where,
        include: {
          warehouse: {
            select: { id: true, code: true, city: true, pincode: true },
          },
          shipment: {
            select: {
              id: true,
              status: true,
              awbCode: true,
              courierName: true,
            },
          },
          session: { select: { id: true, phase: true } },
          lines: {
            include: {
              orderItem: {
                select: {
                  id: true,
                  productName: true,
                  imageUrl: true,
                  size: true,
                  quantity: true,
                },
              },
            },
          },
          order: {
            select: {
              id: true,
              orderNumber: true,
              status: true,
              shippingName: true,
              shippingCity: true,
              shippingPincode: true,
              createdAt: true,
            },
          },
        },
        orderBy: [{ updatedAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: packs.map((p) => ({
        packId: p.id,
        sequence: p.sequence,
        label: this.packLabel(p.sequence),
        status: p.status,
        awbCode: p.awbCode,
        warehouseId: p.warehouseId,
        warehouse: p.warehouse,
        sessionPhase: p.session?.phase ?? null,
        shipment: p.shipment,
        failIntentAt: p.failIntentAt?.toISOString() ?? null,
        exceptionNote: p.exceptionNote,
        items: p.lines.map((l) => ({
          id: l.orderItem.id,
          productName: l.orderItem.productName,
          imageUrl: l.orderItem.imageUrl,
          size: l.orderItem.size,
          quantity: l.quantity,
          failedQty: l.failedQty,
          failReason: l.failReason,
        })),
        order: {
          id: p.order.id,
          orderNumber: p.order.orderNumber,
          status: p.order.status,
          shippingName: p.order.shippingName,
          shippingCity: p.order.shippingCity,
          shippingPincode: p.order.shippingPincode,
          createdAt: p.order.createdAt.toISOString(),
        },
      })),
      total,
      page,
      pageSize,
    };
  }

  async deskCounts(params: { warehouseId?: string; q?: string }) {
    const stages: DeskStage[] = [
      'to_pick',
      'packing',
      'waybill',
      'ready',
      'out',
      'failed',
    ];
    const entries = await Promise.all(
      stages.map(async (stage) => {
        const res = await this.listDesk({
          ...params,
          stage,
          page: 1,
          pageSize: 1,
        });
        return [stage, res.total] as const;
      }),
    );
    return Object.fromEntries(entries) as Record<DeskStage, number>;
  }

  private async nextTicketNumber(
    tx: Prisma.TransactionClient,
    orderNumber: string,
  ) {
    const prefix = `TKT-${orderNumber}-`;
    const latest = await tx.supportTicket.findFirst({
      where: { ticketNumber: { startsWith: prefix } },
      orderBy: { ticketNumber: 'desc' },
      select: { ticketNumber: true },
    });
    let seq = 1;
    if (latest?.ticketNumber) {
      const n = Number(latest.ticketNumber.slice(prefix.length));
      if (Number.isFinite(n)) seq = n + 1;
    }
    return `${prefix}${String(seq).padStart(2, '0')}`;
  }
}
