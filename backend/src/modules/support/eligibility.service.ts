import { Injectable } from '@nestjs/common';
import {
  FulfillmentPackStatus,
  MarketReverseMode,
  OrderStatus,
  ReturnReason,
  SupportTicketCategory,
  SupportTicketStatus,
  SupportTicketType,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

export type ResolvedCommercePolicy = {
  marketId: string | null;
  cancelUntilStatus: OrderStatus;
  returnsEnabled: boolean;
  returnWindowDays: number;
  returnShipBackDays: number;
  reverseMode: MarketReverseMode;
  reversePickupFeeMinor: number;
  freeReturnReasons: ReturnReason[];
  refundOriginalShippingOnFullReturn: boolean;
  refundDuties: boolean;
  rvpQcEnabled: boolean;
  exchangePreferred: boolean;
  restockingFeeMinor: number;
  serialReturnerWindowDays: number | null;
  serialReturnerFeeBumpMinor: number;
};

export type OrderEligibility = {
  canCancel: boolean;
  canCancelReason: string | null;
  /** True when cancel is a request (paid) vs auto-release (unpaid) */
  cancelRequiresSupport: boolean;
  canReturn: boolean;
  canReturnReason: string | null;
  canOpenSupport: boolean;
  returnBy: string | null;
  returnWindowDays: number;
  returnShipBackDays: number;
  reverseMode: MarketReverseMode;
  reversePickupFeeMinor: number;
  freeReturnReasons: ReturnReason[];
  estimatedReverseFeePaise: number | null;
  deliveredAt: Date | null;
  status: OrderStatus;
  refundStatus: string;
  marketId: string | null;
  cancelPending: boolean;
  returnPending: boolean;
  refundPending: boolean;
  serialReturner: boolean;
  exchangePreferred: boolean;
};

/** Customer-facing return reasons. We refund — we do not exchange. */
export const ALLOWED_RETURN_REASONS: ReturnReason[] = [
  ReturnReason.DEFECT,
  ReturnReason.WRONG_ITEM,
  ReturnReason.SIZE_FIT,
];

export const DEFAULT_FREE_RETURN_REASONS: ReturnReason[] = [
  ReturnReason.DEFECT,
  ReturnReason.WRONG_ITEM,
  ReturnReason.SIZE_FIT,
];

export function requiresReturnPhotos(reason: ReturnReason | null | undefined) {
  return (
    reason === ReturnReason.DEFECT || reason === ReturnReason.WRONG_ITEM
  );
}

const STATUS_RANK: Partial<Record<OrderStatus, number>> = {
  [OrderStatus.PENDING_PAYMENT]: 0,
  [OrderStatus.PAID]: 1,
  [OrderStatus.CONFIRMED]: 2,
  [OrderStatus.CANCEL_REQUESTED]: 2,
  [OrderStatus.PACKED]: 3,
  [OrderStatus.PARTIALLY_SHIPPED]: 4,
  [OrderStatus.SHIPPED]: 5,
  [OrderStatus.DELIVERED]: 6,
  [OrderStatus.CANCELLED]: 99,
  [OrderStatus.FAILED_PAYMENT]: 99,
};

@Injectable()
export class EligibilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async resolvePolicy(marketId: string | null): Promise<ResolvedCommercePolicy> {
    const store = await this.settings.get();
    if (marketId) {
      const row = await this.prisma.marketCommercePolicy.findUnique({
        where: { marketId },
      });
      if (row) {
        const free = Array.isArray(row.freeReturnReasonsJson)
          ? (row.freeReturnReasonsJson as string[]).filter((r) =>
              ALLOWED_RETURN_REASONS.includes(r as ReturnReason),
            )
          : [];
        return {
          marketId,
          cancelUntilStatus: row.cancelUntilStatus,
          returnsEnabled: row.returnsEnabled,
          returnWindowDays: row.returnWindowDays,
          returnShipBackDays: row.returnShipBackDays,
          reverseMode: row.reverseMode,
          reversePickupFeeMinor: row.reversePickupFeeMinor,
          freeReturnReasons:
            free.length > 0
              ? (free as ReturnReason[])
              : [...DEFAULT_FREE_RETURN_REASONS],
          refundOriginalShippingOnFullReturn:
            row.refundOriginalShippingOnFullReturn,
          refundDuties: row.refundDuties,
          rvpQcEnabled: row.rvpQcEnabled,
          exchangePreferred: row.exchangePreferred,
          restockingFeeMinor: row.restockingFeeMinor,
          serialReturnerWindowDays: row.serialReturnerWindowDays,
          serialReturnerFeeBumpMinor: row.serialReturnerFeeBumpMinor,
        };
      }
      const market = await this.prisma.market.findUnique({
        where: { id: marketId },
        select: { countryCodes: true },
      });
      const india = market?.countryCodes?.includes('IN') ?? true;
      return {
        marketId,
        cancelUntilStatus: OrderStatus.CONFIRMED,
        returnsEnabled: true,
        returnWindowDays: 1,
        returnShipBackDays: store.returnShipBackDays || 7,
        reverseMode: india ? MarketReverseMode.RVP : MarketReverseMode.SELF_SHIP,
        reversePickupFeeMinor: 0,
        freeReturnReasons: [...DEFAULT_FREE_RETURN_REASONS],
        refundOriginalShippingOnFullReturn: true,
        refundDuties: false,
        rvpQcEnabled: india,
        exchangePreferred: true,
        restockingFeeMinor: 0,
        serialReturnerWindowDays: null,
        serialReturnerFeeBumpMinor: 0,
      };
    }
    return {
      marketId: null,
      cancelUntilStatus: OrderStatus.CONFIRMED,
      returnsEnabled: true,
      returnWindowDays: 1,
      returnShipBackDays: store.returnShipBackDays || 7,
      reverseMode: MarketReverseMode.RVP,
      reversePickupFeeMinor: 0,
      freeReturnReasons: [...DEFAULT_FREE_RETURN_REASONS],
      refundOriginalShippingOnFullReturn: true,
      refundDuties: false,
      rvpQcEnabled: true,
      exchangePreferred: true,
      restockingFeeMinor: 0,
      serialReturnerWindowDays: null,
      serialReturnerFeeBumpMinor: 0,
    };
  }

  reverseFeeForReason(
    policy: ResolvedCommercePolicy,
    reason: ReturnReason | null | undefined,
    opts?: { serialReturner?: boolean },
  ): number {
    if (reason && policy.freeReturnReasons.includes(reason)) return 0;
    let fee = Math.max(0, policy.reversePickupFeeMinor);
    if (opts?.serialReturner) {
      fee += Math.max(0, policy.serialReturnerFeeBumpMinor);
    }
    return fee;
  }

  private rank(status: OrderStatus) {
    return STATUS_RANK[status] ?? 50;
  }

  /**
   * Packs past warehouse pick cannot be cancelled — customer returns after delivery.
   * CANCEL_REQUESTED holds order status, so we must read packs, not only order.status.
   */
  async tooLateToCancel(orderId: string): Promise<string | null> {
    const hit = await this.prisma.fulfillmentPack.findFirst({
      where: {
        orderId,
        status: {
          in: [
            FulfillmentPackStatus.PACKED,
            FulfillmentPackStatus.LABELLED,
            FulfillmentPackStatus.SHIPPED,
            FulfillmentPackStatus.DELIVERED,
          ],
        },
      },
      select: { id: true },
    });
    if (!hit) return null;
    return 'This order has already been packed or handed to the courier. Cancel is no longer possible — return after delivery.';
  }

  async forOrder(order: {
    id: string;
    status: OrderStatus;
    deliveredAt: Date | null;
    refundStatus: string;
    marketId: string | null;
    userId?: string | null;
  }): Promise<OrderEligibility> {
    const policy = await this.resolvePolicy(order.marketId);

    let serialReturner = false;
    if (order.userId) {
      const u = await this.prisma.user.findUnique({
        where: { id: order.userId },
        select: { serialReturner: true, returnRequestCount: true },
      });
      serialReturner =
        Boolean(u?.serialReturner) || (u?.returnRequestCount ?? 0) >= 3;
    }

    const windowDays =
      serialReturner && policy.serialReturnerWindowDays != null
        ? policy.serialReturnerWindowDays
        : policy.returnWindowDays;
    const feeBase = this.reverseFeeForReason(policy, null, { serialReturner });

    const openTickets = await this.prisma.supportTicket.findMany({
      where: {
        orderId: order.id,
        status: {
          in: [
            SupportTicketStatus.OPEN,
            SupportTicketStatus.IN_PROGRESS,
            SupportTicketStatus.AWAITING_SHIPMENT,
            SupportTicketStatus.RECEIVED,
          ],
        },
      },
      select: { type: true, category: true, status: true },
    });

    const cancelPending =
      order.status === OrderStatus.CANCEL_REQUESTED ||
      openTickets.some(
        (t) =>
          t.category === SupportTicketCategory.CANCEL_ORDER &&
          (t.status === SupportTicketStatus.OPEN ||
            t.status === SupportTicketStatus.IN_PROGRESS),
      );
    const returnPending = openTickets.some(
      (t) => t.type === SupportTicketType.RETURN,
    );
    const refundPending =
      order.refundStatus === 'PENDING' ||
      order.refundStatus === 'PROCESSING' ||
      openTickets.some((t) => t.type === SupportTicketType.REFUND_REQUEST);

    let canCancel = false;
    let canCancelReason: string | null = null;
    const unpaid = order.status === OrderStatus.PENDING_PAYMENT;
    const paidCancellable =
      order.status === OrderStatus.PAID ||
      order.status === OrderStatus.CONFIRMED;

    if (order.status === OrderStatus.CANCELLED) {
      canCancelReason = 'Order already cancelled';
    } else if (cancelPending) {
      canCancelReason = 'Cancel pending with support';
    } else if (unpaid || paidCancellable) {
      const untilRank = this.rank(policy.cancelUntilStatus);
      if (this.rank(order.status) <= untilRank) {
        const late = unpaid ? null : await this.tooLateToCancel(order.id);
        if (late) {
          canCancelReason = late;
        } else {
          canCancel = true;
        }
      } else {
        canCancelReason = 'Order can no longer be cancelled online';
      }
    } else {
      canCancelReason = 'Order can no longer be cancelled online';
    }

    let canReturn = false;
    let canReturnReason: string | null = null;
    let returnBy: string | null = null;

    if (!policy.returnsEnabled || policy.reverseMode === MarketReverseMode.DISABLED) {
      canReturnReason = 'Returns are not available for this market';
    } else if (order.status !== OrderStatus.DELIVERED || !order.deliveredAt) {
      canReturnReason = null; // hide — wrong stage
    } else if (returnPending) {
      canReturnReason = 'A return is already in progress';
    } else if (cancelPending) {
      canReturnReason = 'Cancel is pending for this order';
    } else {
      const deadline = new Date(order.deliveredAt);
      deadline.setDate(deadline.getDate() + windowDays);
      returnBy = deadline.toISOString();
      if (Date.now() <= deadline.getTime()) {
        canReturn = true;
      } else {
        canReturnReason = `Return window ended ${deadline.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })}`;
      }
    }

    return {
      canCancel,
      canCancelReason,
      cancelRequiresSupport: !unpaid && canCancel,
      canReturn,
      canReturnReason,
      canOpenSupport: Boolean(order.userId) && order.status !== OrderStatus.PENDING_PAYMENT,
      returnBy,
      returnWindowDays: windowDays,
      returnShipBackDays: policy.returnShipBackDays,
      reverseMode: policy.reverseMode,
      reversePickupFeeMinor: feeBase,
      freeReturnReasons: policy.freeReturnReasons,
      estimatedReverseFeePaise: feeBase,
      deliveredAt: order.deliveredAt,
      status: order.status,
      refundStatus: order.refundStatus,
      marketId: order.marketId,
      cancelPending,
      returnPending,
      refundPending,
      serialReturner,
      exchangePreferred: policy.exchangePreferred,
    };
  }
}
