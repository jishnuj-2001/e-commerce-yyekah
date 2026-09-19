import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  FulfillmentPackStatus,
  OrderStatus,
  Prisma,
  ProductStatus,
  RefundStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { FinanceService } from '../finance/finance.service';
import { InventoryService } from '../inventory/inventory.service';
import { MediaService } from '../media/media.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentsService } from '../payments/payments.service';
import {
  PromotionsService,
  type CheckoutDiscountContext,
} from '../promotions/promotions.service';
import { SettingsService } from '../settings/settings.service';
import { DelhiveryApiService } from '../shipping/delhivery-api.service';
import { AllocationService } from '../shipping/allocation.service';
import { TrackingWebhookService } from '../shipping/tracking-webhook.service';
import { ProviderRuntimeService } from '../providers/provider-runtime.service';
import { SupportService } from '../support/support.service';
import { CancelWorkflowService } from '../support/cancel-workflow.service';
import { AlertsService } from '../alerts/alerts.service';
import { buildOrderTimeline, formatPaymentMethod } from './order-timeline.util';
import { buildPackTimeline } from './pack-timeline.util';
import { renderPackingSlipHtml } from './packing-slip.util';
import {
  renderInvoicePdf,
  renderInvoiceHtml,
  formatSequentialInvoice,
  invoiceDownloadFilename,
} from './invoice.util';
import {
  DEFAULT_GST_BREAKUP_OPTS,
  resolveDefaultGstRateBps,
} from './gst-settings.util';
import { estimateDeliveryDays } from '../shipping/eta.util';
import { FulfillmentUnavailableException } from '../../common/errors/commerce.exceptions';
import {
  MarketResolutionService,
  type ResolvedMarket,
} from '../markets/market-resolution.service';
import { MarketDeliveryService } from '../markets/market-delivery.service';
import { MarketShippingService } from '../markets/market-shipping.service';
import type {
  FulfillmentPlanResult,
  PlanLineInput,
} from '../shipping/allocation.service';
import { packLineShippableQty } from './pack-line.util';
import {
  assertMarketCountryMatch,
  isIndiaCountry,
  normalizeCheckoutPhoneForCountry,
  normalizeCountryCode,
  normalizePostalCode,
} from './checkout-market.util';

export type CheckoutItemInput = {
  productId: string;
  size: string;
  quantity: number;
  /** Staff create only — override catalog unit price (paise). */
  unitPaise?: number;
};

export type ShippingInput = {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  countryCode?: string;
};

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    private readonly payments: PaymentsService,
    private readonly notifications: NotificationsService,
    private readonly promotions: PromotionsService,
    private readonly settings: SettingsService,
    private readonly delhiveryApi: DelhiveryApiService,
    private readonly allocation: AllocationService,
    private readonly media: MediaService,
    private readonly finance: FinanceService,
    private readonly support: SupportService,
    private readonly cancelWorkflow: CancelWorkflowService,
    private readonly alerts: AlertsService,
    private readonly markets: MarketResolutionService,
    private readonly marketShipping: MarketShippingService,
    private readonly marketDelivery: MarketDeliveryService,
    private readonly tracking: TrackingWebhookService,
    private readonly providerRuntime: ProviderRuntimeService,
  ) {}

  private discountContext(
    resolved: PlanLineInput[],
    subtotalPaise: number,
    market?: ResolvedMarket,
    opts?: {
      email?: string;
      userId?: string;
      couponCode?: string;
      allowExplicitCode?: boolean;
    },
  ): CheckoutDiscountContext {
    return {
      subtotalPaise,
      productIds: [...new Set(resolved.map((l) => l.productId))],
      linePaise: (() => {
        const byProduct = new Map<string, number>();
        for (const l of resolved) {
          byProduct.set(
            l.productId,
            (byProduct.get(l.productId) ?? 0) + l.unitPaise * l.quantity,
          );
        }
        return [...byProduct.entries()].map(([productId, paise]) => ({
          productId,
          paise,
        }));
      })(),
      marketId: market?.id,
      customerEmail: opts?.email,
      customerUserId: opts?.userId,
      couponCode: opts?.allowExplicitCode ? opts?.couponCode : undefined,
      allowExplicitCode: Boolean(opts?.allowExplicitCode),
    };
  }

  private nextOrderNumber(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `YYK-${y}${m}${day}-${rand}`;
  }

  private readonly orderItemInclude = {
    items: {
      include: {
        variant: {
          include: {
            product: {
              include: {
                images: { orderBy: { sortOrder: 'asc' as const }, take: 1 },
              },
            },
          },
        },
      },
    },
    statusEvents: { orderBy: { createdAt: 'asc' as const } },
    fulfillmentWarehouse: {
      select: {
        id: true,
        code: true,
        name: true,
        city: true,
        pincode: true,
        shiprocketPickupName: true,
      },
    },
    shipments: {
      orderBy: { createdAt: 'desc' as const },
      take: 1,
      select: {
        id: true,
        status: true,
        awbCode: true,
        courierName: true,
        pickupScheduledAt: true,
        pickupExternalId: true,
        provider: true,
        scans: {
          orderBy: { scannedAt: 'asc' as const },
          select: {
            status: true,
            statusType: true,
            location: true,
            instructions: true,
            scannedAt: true,
            source: true,
          },
        },
      },
    },
    warehouseReassignments: {
      orderBy: { createdAt: 'desc' as const },
      take: 10,
      select: {
        id: true,
        reason: true,
        createdAt: true,
        createdBy: true,
        fromWarehouse: { select: { id: true, code: true, name: true } },
        toWarehouse: { select: { id: true, code: true, name: true } },
      },
    },
    fulfillmentPacks: {
      orderBy: { sequence: 'asc' as const },
      include: {
        warehouse: {
          select: {
            id: true,
            code: true,
            name: true,
            city: true,
            pincode: true,
          },
        },
        lines: {
          include: {
            orderItem: {
              select: {
                id: true,
                productName: true,
                imageUrl: true,
                size: true,
                quantity: true,
                unitPaise: true,
                productId: true,
                variantId: true,
              },
            },
          },
        },
        shipment: {
          select: {
            id: true,
            status: true,
            awbCode: true,
            courierName: true,
            pickupScheduledAt: true,
            scans: {
              orderBy: { scannedAt: 'asc' as const },
              select: {
                status: true,
                statusType: true,
                location: true,
                instructions: true,
                scannedAt: true,
                source: true,
              },
            },
          },
        },
      },
    },
    market: {
      select: { id: true, name: true, handle: true, currencyCode: true },
    },
  } satisfies Prisma.OrderInclude;

  private async recordStatusEvent(
    tx: Prisma.TransactionClient,
    orderId: string,
    status: OrderStatus,
    note?: string,
  ) {
    await tx.orderStatusEvent.create({
      data: { orderId, status, note: note ?? null },
    });
  }

  private toPublicOrder(
    order: Prisma.OrderGetPayload<{
      include: {
        items: {
          include: {
            variant: {
              include: {
                product: { include: { images: true } };
              };
            };
          };
        };
        statusEvents: true;
      };
    }>,
  ) {
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      email: order.email,
      phone: order.phone,
      status: order.status,
      subtotalPaise: order.subtotalPaise,
      shippingListPaise: order.shippingListPaise,
      shippingPaise: order.shippingPaise,
      shippingDiscountPaise: order.shippingDiscountPaise,
      discountPaise: order.discountPaise,
      totalPaise: order.totalPaise,
      currency: order.currency,
      couponCode: order.couponCode,
      paymentMethod: order.paymentMethod,
      paymentLabel: formatPaymentMethod(order.paymentMethod, order.status),
      razorpayPaymentId: order.razorpayPaymentId ?? null,
      razorpayOrderId: order.razorpayOrderId ?? null,
      shipping: {
        name: order.shippingName,
        line1: order.shippingLine1,
        line2: order.shippingLine2,
        city: order.shippingCity,
        state: order.shippingState,
        pincode: order.shippingPincode,
      },
      trackingNumber: order.trackingNumber,
      courier: order.courier,
      fulfillmentWarehouseId: order.fulfillmentWarehouseId ?? null,
      fulfillmentWarehouse:
        (
          order as typeof order & {
            fulfillmentWarehouse?: {
              id: string;
              code: string;
              name: string;
              city: string;
              pincode: string;
              shiprocketPickupName?: string | null;
            } | null;
          }
        ).fulfillmentWarehouse ?? null,
      estimatedDeliveryDays: order.estimatedDeliveryDays ?? null,
      shipment: (
        order as typeof order & {
          shipments?: {
            id: string;
            status: string;
            awbCode: string | null;
            courierName: string | null;
            pickupScheduledAt: Date | null;
            pickupExternalId: string | null;
            provider: string;
            scans?: {
              status: string;
              statusType: string | null;
              location: string | null;
              instructions: string | null;
              scannedAt: Date;
              source: string;
            }[];
          }[];
        }
      ).shipments?.[0]
        ? (() => {
            const s = (
              order as typeof order & {
                shipments: {
                  id: string;
                  status: string;
                  awbCode: string | null;
                  courierName: string | null;
                  pickupScheduledAt: Date | null;
                  pickupExternalId: string | null;
                  provider: string;
                  scans?: {
                    status: string;
                    statusType: string | null;
                    location: string | null;
                    instructions: string | null;
                    scannedAt: Date;
                    source: string;
                  }[];
                }[];
              }
            ).shipments[0];
            return {
              id: s.id,
              status: s.status,
              awbCode: s.awbCode,
              courierName: s.courierName,
              pickupScheduledAt: s.pickupScheduledAt,
              pickupExternalId: s.pickupExternalId,
              provider: s.provider,
              scans: (s.scans ?? []).map((sc) => ({
                status: sc.status,
                statusType: sc.statusType,
                location: sc.location,
                instructions: sc.instructions,
                at: sc.scannedAt.toISOString(),
                source: sc.source,
              })),
            };
          })()
        : null,
      scans:
        (
          order as typeof order & {
            shipments?: {
              scans?: {
                status: string;
                statusType: string | null;
                location: string | null;
                instructions: string | null;
                scannedAt: Date;
                source: string;
              }[];
            }[];
          }
        ).shipments?.[0]?.scans?.map((sc) => ({
          status: sc.status,
          statusType: sc.statusType,
          location: sc.location,
          instructions: sc.instructions,
          at: sc.scannedAt.toISOString(),
          source: sc.source,
        })) ?? [],
      trackingUrl: null,
      warehouseReassignments:
        (
          order as typeof order & {
            warehouseReassignments?: {
              id: string;
              reason: string;
              createdAt: Date;
              createdBy: string | null;
              fromWarehouse: { id: string; code: string; name: string } | null;
              toWarehouse: { id: string; code: string; name: string };
            }[];
          }
        ).warehouseReassignments?.map((r) => ({
          id: r.id,
          reason: r.reason,
          createdAt: r.createdAt.toISOString(),
          createdBy: r.createdBy,
          fromWarehouse: r.fromWarehouse,
          toWarehouse: r.toWarehouse,
        })) ?? [],
      packs:
        (
          order as typeof order & {
            fulfillmentPacks?: {
              id: string;
              sequence: number;
              status: string;
              estimatedDays: number | null;
              shippingListPaise: number;
              shippingPaise: number;
              awbCode: string | null;
              exceptionNote: string | null;
              packageType?: string | null;
              packageTypeCustom?: string | null;
              packageWeightG?: number | null;
              packageLengthCm?: number | null;
              packageWidthCm?: number | null;
              packageHeightCm?: number | null;
              updatedAt: Date;
              failIntentReason?: string | null;
              failIntentRestock?: unknown;
              failIntentAt?: Date | null;
              warehouse: {
                id: string;
                code: string;
                name: string;
                city: string;
                pincode: string;
              };
              lines: {
                quantity: number;
                failedQty?: number;
                failReason?: string | null;
                orderItem: {
                  id: string;
                  productName: string;
                  imageUrl: string | null;
                  size: string;
                  quantity: number;
                  unitPaise: number;
                  productId: string | null;
                  variantId: string | null;
                };
              }[];
              shipment: {
                id: string;
                status: string;
                awbCode: string | null;
                courierName: string | null;
                pickupScheduledAt: Date | null;
                scans?: {
                  status: string;
                  statusType: string | null;
                  location: string | null;
                  instructions: string | null;
                  scannedAt: Date;
                  source: string;
                }[];
              } | null;
            }[];
          }
        ).fulfillmentPacks?.map((p) => {
          const packRow = {
            id: p.id,
            sequence: p.sequence,
            label: `Pack ${String.fromCharCode(64 + p.sequence)}`,
            status: p.status,
            estimatedDays: p.estimatedDays,
            shippingListPaise: p.shippingListPaise,
            shippingPaise: p.shippingPaise,
            awbCode: p.awbCode,
            exceptionNote: p.exceptionNote,
            packageType: p.packageType ?? null,
            packageTypeCustom: p.packageTypeCustom ?? null,
            packageWeightG: p.packageWeightG ?? null,
            packageLengthCm: p.packageLengthCm ?? null,
            packageWidthCm: p.packageWidthCm ?? null,
            packageHeightCm: p.packageHeightCm ?? null,
            failIntentReason: p.failIntentReason ?? null,
            failIntentAt: p.failIntentAt?.toISOString() ?? null,
            failIntentRestock: Array.isArray(p.failIntentRestock)
              ? (p.failIntentRestock as {
                  orderItemId: string;
                  quantity: number;
                }[])
              : null,
            warehouse: p.warehouse,
            shipment: p.shipment
              ? {
                  id: p.shipment.id,
                  status: p.shipment.status,
                  awbCode: p.shipment.awbCode,
                  courierName: p.shipment.courierName,
                  pickupScheduledAt: p.shipment.pickupScheduledAt,
                  scans: (p.shipment.scans ?? []).map((sc) => ({
                    status: sc.status,
                    statusType: sc.statusType,
                    location: sc.location,
                    instructions: sc.instructions,
                    at: sc.scannedAt.toISOString(),
                    source: sc.source,
                  })),
                }
              : null,
            items: p.lines.map((l) => ({
              id: l.orderItem.id,
              productId: l.orderItem.productId,
              productName: l.orderItem.productName,
              imageUrl: l.orderItem.imageUrl,
              size: l.orderItem.size,
              quantity: l.quantity,
              failedQty: l.failedQty ?? 0,
              failReason: l.failReason ?? null,
              unitPaise: l.orderItem.unitPaise,
              variantId: l.orderItem.variantId,
            })),
          };
          const timeline = buildPackTimeline(
            {
              id: p.id,
              sequence: p.sequence,
              label: packRow.label,
              status: p.status,
              awbCode: p.awbCode,
              exceptionNote: p.exceptionNote,
              updatedAt: p.updatedAt,
              warehouse: p.warehouse,
              shipment: p.shipment
                ? {
                    awbCode: p.shipment.awbCode,
                    pickupScheduledAt: p.shipment.pickupScheduledAt,
                    scans: p.shipment.scans,
                  }
                : null,
            },
            order,
            order.statusEvents ?? [],
          );
          return { ...packRow, timeline };
        }) ?? [],
      notes: order.notes,
      paymentLinkUrl:
        (order as { paymentLinkUrl?: string | null }).paymentLinkUrl ?? null,
      paidAt: order.paidAt,
      deliveredAt: order.deliveredAt,
      invoiceUrl: order.invoiceUrl,
      refundStatus: order.refundStatus,
      refundAmountPaise: order.refundAmountPaise,
      refundedAt: order.refundedAt,
      marketId: order.marketId ?? null,
      marketName:
        (
          order as typeof order & {
            market?: { name: string } | null;
          }
        ).market?.name ?? null,
      presentmentCurrency: order.presentmentCurrency ?? order.currency,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
      timeline: buildOrderTimeline(order),
      items: order.items.map((i) => {
        const row = i as typeof i & {
          productId?: string | null;
          imageUrl?: string | null;
        };
        return {
          id: row.id,
          productId:
            row.productId ||
            row.variant?.productId ||
            row.variant?.product?.id ||
            null,
          productName: row.productName,
          imageUrl:
            row.imageUrl || row.variant?.product?.images?.[0]?.url || null,
          size: row.size,
          quantity: row.quantity,
          unitPaise: row.unitPaise,
          compareAtPaise: (() => {
            const snapped = row.compareAtPaise;
            if (snapped != null && snapped > 0) return snapped;
            const catalog =
              row.variant?.product?.compareAtPaise ??
              row.variant?.product?.pricePaise ??
              null;
            return Math.max(catalog ?? row.unitPaise, row.unitPaise);
          })(),
          variantId: row.variantId,
        };
      }),
    };
  }

  private lineKey(productId: string, size: string) {
    return `${productId}::${size}`;
  }

  private clampDiscountPaise(discountPaise: number, subtotalPaise: number) {
    return Math.min(
      Math.max(0, Math.floor(Number(discountPaise) || 0)),
      Math.max(0, subtotalPaise),
    );
  }

  private async filterInStockLines<
    T extends { variantId: string; quantity: number },
  >(lines: T[]): Promise<T[]> {
    if (!lines.length) return [];
    const variants = await this.prisma.productVariant.findMany({
      where: { id: { in: [...new Set(lines.map((l) => l.variantId))] } },
      select: { id: true, onHand: true, reserved: true },
    });
    const atp = new Map(
      variants.map((v) => [v.id, Math.max(0, v.onHand - v.reserved)]),
    );
    return lines.filter((l) => (atp.get(l.variantId) ?? 0) >= l.quantity);
  }

  private async quoteOnLines(
    lines: PlanLineInput[],
    market: ResolvedMarket,
    opts?: {
      email?: string;
      userId?: string;
      couponCode?: string;
      allowExplicitCode?: boolean;
    },
  ): Promise<{ discountPaise: number; appliedCode: string | null }> {
    const inStock = await this.filterInStockLines(lines);
    const subtotalPaise = inStock.reduce(
      (s, l) => s + l.unitPaise * l.quantity,
      0,
    );
    const quoted = await this.promotions.resolveCheckoutDiscount(
      this.discountContext(inStock, subtotalPaise, market, opts),
    );
    if (!quoted) return { discountPaise: 0, appliedCode: null };
    return {
      discountPaise: this.clampDiscountPaise(
        quoted.discountPaise,
        Math.min(quoted.qualifyingSubtotalPaise, subtotalPaise),
      ),
      appliedCode: quoted.coupon.code,
    };
  }

  private coalesceCheckoutItems(
    items: CheckoutItemInput[],
    maxQty: number,
  ): CheckoutItemInput[] {
    const merged = new Map<string, CheckoutItemInput>();
    for (const line of items) {
      const productId = line.productId?.trim() ?? '';
      const size = line.size?.trim() ?? '';
      const quantity = Math.floor(Number(line.quantity) || 0);
      if (!productId || !size || quantity < 1) {
        throw new BadRequestException('Invalid cart line');
      }
      const key = this.lineKey(productId, size);
      const prev = merged.get(key);
      const nextQty = (prev?.quantity ?? 0) + quantity;
      if (nextQty > maxQty) {
        throw new BadRequestException(
          `Quantity for a single item cannot exceed ${maxQty}`,
        );
      }
      merged.set(key, {
        productId,
        size,
        quantity: nextQty,
        unitPaise: line.unitPaise ?? prev?.unitPaise,
      });
    }
    return [...merged.values()];
  }

  async resolveCheckoutLines(
    items: CheckoutItemInput[],
    marketHandle?: string | null,
    opts?: { allowPriceOverride?: boolean },
  ) {
    const allowOverride = Boolean(opts?.allowPriceOverride);
    const coalesced = this.coalesceCheckoutItems(
      items,
      allowOverride ? 500 : 99,
    );
    const market = await this.markets.resolve(marketHandle);
    const overrides =
      market != null
        ? await this.markets.productPriceMap(
            coalesced.map((i) => i.productId),
            market.id,
          )
        : new Map();

    const resolved: {
      key: string;
      variantId: string;
      productId: string;
      productName: string;
      imageUrl: string | null;
      size: string;
      quantity: number;
      unitPaise: number;
      compareAtPaise: number;
    }[] = [];

    for (const line of coalesced) {
      if (line.quantity < 1 || line.quantity > (allowOverride ? 500 : 99)) {
        throw new BadRequestException('Invalid quantity');
      }
      const product = await this.prisma.product.findFirst({
        where: {
          id: line.productId,
          status: ProductStatus.PUBLISHED,
        },
        include: {
          variants: { where: { size: line.size } },
          images: { orderBy: { sortOrder: 'asc' }, take: 1 },
        },
      });
      if (!product || !product.variants[0]) {
        throw new BadRequestException(
          `Product/size unavailable: ${line.productId} / ${line.size}`,
        );
      }
      const variant = product.variants[0];
      const catalogInr = await this.promotions.effectivePricePaise({
        pricePaise: product.pricePaise,
        compareAtPaise: product.compareAtPaise,
        category: product.category,
        collection: product.collection,
      });
      let unitPaise =
        allowOverride && line.unitPaise != null && line.unitPaise > 0
          ? Math.round(line.unitPaise)
          : catalogInr;
      let compareBase = Math.max(
        product.compareAtPaise ?? product.pricePaise,
        unitPaise,
        catalogInr,
      );

      if (
        market &&
        !(allowOverride && line.unitPaise != null && line.unitPaise > 0)
      ) {
        const priced = this.markets.resolveProductPrice({
          basePricePaise: catalogInr,
          baseCompareAtPaise: product.compareAtPaise,
          market,
          manualOverride: overrides.get(product.id) ?? null,
        });
        unitPaise = priced.pricePaise;
        compareBase =
          priced.compareAtPaise ??
          this.markets.resolveProductPrice({
            basePricePaise: compareBase,
            baseCompareAtPaise: null,
            market,
            manualOverride: overrides.get(product.id) ?? null,
          }).pricePaise;
      }

      resolved.push({
        key: this.lineKey(product.id, variant.size),
        variantId: variant.id,
        productId: product.id,
        productName: product.name,
        imageUrl: product.images[0]?.url ?? null,
        size: variant.size,
        quantity: line.quantity,
        unitPaise,
        compareAtPaise: Math.max(compareBase, unitPaise),
      });
    }
    return resolved;
  }

  private async resolveCheckoutMarket(params: {
    marketHandle?: string | null;
    countryCode: string;
  }): Promise<ResolvedMarket> {
    const market = await this.markets.resolveRequired(params.marketHandle);
    assertMarketCountryMatch(market, params.countryCode);
    return market;
  }

  private async buildInternationalPlan(params: {
    lines: PlanLineInput[];
    destPostal: string;
    countryCode: string;
    market: ResolvedMarket;
    discountPaise: number;
  }): Promise<FulfillmentPlanResult> {
    const quote = await this.marketShipping.quoteStandard({
      marketId: params.market.id,
      countryCode: params.countryCode,
    });
    const subtotalPaise = params.lines.reduce(
      (s, l) => s + l.unitPaise * l.quantity,
      0,
    );
    const discountPaise = Math.max(0, params.discountPaise);
    const afterDiscountPaise = Math.max(0, subtotalPaise - discountPaise);

    if (!quote) {
      return {
        destPin: params.destPostal,
        canCheckout: false,
        packs: [],
        unavailable: params.lines.map((l) => ({
          key: l.key,
          variantId: l.variantId,
          productId: l.productId,
          productName: l.productName,
          imageUrl: l.imageUrl,
          size: l.size,
          quantity: l.quantity,
          code: 'UNSERVICEABLE',
          message: `International shipping is not configured for ${params.countryCode}`,
        })),
        subtotalPaise,
        discountPaise,
        afterDiscountPaise,
        shippingListPaise: 0,
        shippingPaise: 0,
        shippingDiscountPaise: 0,
        totalPaise: afterDiscountPaise,
        freeShipping: false,
        packCount: 0,
        message: 'Shipping unavailable for this destination',
      };
    }

    const warehouse =
      (await this.prisma.warehouse.findFirst({
        where: { isActive: true, isPrimary: true },
      })) ??
      (await this.prisma.warehouse.findFirst({
        where: { isActive: true },
        orderBy: { code: 'asc' },
      }));

    if (!warehouse) {
      throw new BadRequestException('No active warehouse configured');
    }

    const unavailable: FulfillmentPlanResult['unavailable'] = [];
    const availableLines: PlanLineInput[] = [];

    for (const line of params.lines) {
      const level = await this.prisma.stockLevel.findUnique({
        where: {
          warehouseId_variantId: {
            warehouseId: warehouse.id,
            variantId: line.variantId,
          },
        },
      });
      const atp = level ? Math.max(0, level.onHand - level.reserved) : 0;
      if (atp < line.quantity) {
        unavailable.push({
          key: line.key,
          variantId: line.variantId,
          productId: line.productId,
          productName: line.productName,
          imageUrl: line.imageUrl,
          size: line.size,
          quantity: line.quantity,
          code: atp <= 0 ? 'OOS' : 'QTY_EXCEEDS_ATP',
          message:
            atp <= 0
              ? 'Sold out'
              : atp === 1
                ? `Only 1 left — bag has ${line.quantity}`
                : `Only ${atp} left — bag has ${line.quantity}`,
          available: atp,
        });
        continue;
      }
      availableLines.push(line);
    }

    if (!availableLines.length) {
      return {
        destPin: params.destPostal,
        canCheckout: false,
        packs: [],
        unavailable,
        subtotalPaise,
        discountPaise,
        afterDiscountPaise,
        shippingListPaise: 0,
        shippingPaise: 0,
        shippingDiscountPaise: 0,
        totalPaise: afterDiscountPaise,
        freeShipping: false,
        packCount: 0,
        message: 'Some items cannot ship internationally',
      };
    }

    const shippingListPaise = quote.priceMinor;
    const shippingPaise = quote.priceMinor;
    const shippingDiscountPaise = 0;

    const totalPaise = afterDiscountPaise + shippingPaise;
    const weightG = availableLines.reduce(
      (s, l) => s + Math.max(250, l.quantity * 250),
      0,
    );

    return {
      destPin: params.destPostal,
      canCheckout: unavailable.length === 0,
      packs: [
        {
          sequence: 1,
          label: 'Pack A',
          warehouseId: warehouse.id,
          warehouseCode: warehouse.code,
          warehouseName: warehouse.name,
          warehouseCity: warehouse.city,
          fromPin: warehouse.pincode,
          estimatedDays: quote.estimatedDays,
          shippingListPaise,
          shippingPaise,
          weightG,
          lines: availableLines.map((l) => ({ ...l })),
        },
      ],
      unavailable,
      subtotalPaise,
      discountPaise,
      afterDiscountPaise,
      shippingListPaise,
      shippingPaise,
      shippingDiscountPaise,
      totalPaise,
      freeShipping: false,
      packCount: 1,
      message:
        unavailable.length > 0
          ? 'Some items cannot ship internationally'
          : null,
    };
  }

  async previewFulfillmentPlan(input: {
    items: CheckoutItemInput[];
    pincode: string;
    countryCode?: string;
    market?: string;
    couponCode?: string;
    email?: string;
    userId?: string;
  }) {
    if (!input.items?.length) {
      throw new BadRequestException('Cart is empty');
    }
    const countryCode = normalizeCountryCode(input.countryCode);
    const postal = normalizePostalCode(input.pincode, countryCode);
    const market = await this.resolveCheckoutMarket({
      marketHandle: input.market,
      countryCode,
    });
    const resolved = await this.resolveCheckoutLines(
      input.items,
      market.handle,
    );
    const quoted = await this.quoteOnLines(resolved, market, {
      email: input.email,
      userId: input.userId,
    });
    const discountPaise = quoted.discountPaise;
    const appliedCode = quoted.appliedCode;

    const plan = isIndiaCountry(countryCode)
      ? await this.allocation.buildPlan({
          lines: resolved,
          destPin: postal.replace(/\D/g, '').slice(0, 6),
          discountPaise,
          marketId: market.id,
        })
      : await this.buildInternationalPlan({
          lines: resolved,
          destPostal: postal,
          countryCode,
          market,
          discountPaise,
        });

    return { ...plan, couponCode: appliedCode };
  }

  private assertShipping(shipping: ShippingInput, countryCode: string) {
    const name = shipping.name?.trim() ?? '';
    const line1 = shipping.line1?.trim() ?? '';
    const city = shipping.city?.trim() ?? '';
    const state = shipping.state?.trim() ?? '';
    const cc = normalizeCountryCode(countryCode);
    const pin = normalizePostalCode(shipping.pincode ?? '', cc);
    if (name.length < 2) {
      throw new BadRequestException('Shipping name is required');
    }
    if (line1.length < 3) {
      throw new BadRequestException('Shipping address is required');
    }
    if (city.length < 2) {
      throw new BadRequestException('City is required');
    }
    if (state.length < 2) {
      throw new BadRequestException('State is required');
    }
    return {
      ...shipping,
      name,
      line1,
      line2: shipping.line2?.trim() || undefined,
      city,
      state,
      pincode: pin,
      countryCode: cc,
    };
  }

  private assertCheckoutPhone(phone?: string, countryCode?: string) {
    if (!phone?.trim()) return undefined;
    return normalizeCheckoutPhoneForCountry(phone, countryCode);
  }

  /** Staff create: accept E.164 (+91… / +1… / etc.) or Indian 10-digit. */
  private assertStaffPhone(phone?: string) {
    if (!phone?.trim()) return undefined;
    const compact = phone.trim().replace(/[\s()-]/g, '');
    if (/^\+[1-9]\d{7,14}$/.test(compact)) {
      return compact;
    }
    return this.assertCheckoutPhone(phone);
  }

  async createCheckoutSession(input: {
    items: CheckoutItemInput[];
    email: string;
    phone?: string;
    shipping: ShippingInput;
    couponCode?: string;
    userId?: string;
    /** Signed-in account email — used for CUSTOMERS offers, not the receipt field. */
    accountEmail?: string;
    market?: string;
    currencyCode?: string;
  }) {
    await this.releaseExpiredPending(30);

    const store = await this.settings.get();
    if (store.maintenanceMode || store.checkoutPaused) {
      throw new BadRequestException(
        store.maintenanceMode
          ? 'The store is temporarily closed. Checkout is unavailable.'
          : 'Checkout is temporarily paused. Please try again later.',
      );
    }

    if (!input.items?.length) {
      throw new BadRequestException('Cart is empty');
    }
    const email = input.email?.trim().toLowerCase() ?? '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new BadRequestException('Valid email required');
    }

    const countryCode = normalizeCountryCode(
      input.shipping.countryCode ?? undefined,
    );
    const market = await this.resolveCheckoutMarket({
      marketHandle: input.market,
      countryCode,
    });
    const presentmentCurrency = market.currencyCode.toUpperCase();
    if (
      input.currencyCode?.trim() &&
      input.currencyCode.trim().toUpperCase() !== presentmentCurrency
    ) {
      throw new BadRequestException(
        'Currency does not match selected market — refresh and try again',
      );
    }

    const shipping = this.assertShipping(input.shipping, countryCode);
    const phone = this.assertCheckoutPhone(input.phone, countryCode);
    if (!phone) {
      throw new BadRequestException('Valid phone number required');
    }

    const resolved = await this.resolveCheckoutLines(
      input.items,
      market.handle,
    );
    const subtotalPaise = resolved.reduce(
      (s, l) => s + l.unitPaise * l.quantity,
      0,
    );

    const quoted = await this.quoteOnLines(resolved, market, {
      email: input.accountEmail,
      userId: input.userId,
    });
    let discountPaise = quoted.discountPaise;
    let appliedCode = quoted.appliedCode;

    let plan = isIndiaCountry(countryCode)
      ? await this.allocation.buildPlan({
          lines: resolved,
          destPin: shipping.pincode.replace(/\D/g, '').slice(0, 6),
          discountPaise,
          marketId: market.id,
        })
      : await this.buildInternationalPlan({
          lines: resolved,
          destPostal: shipping.pincode,
          countryCode,
          market,
          discountPaise,
        });
    if (!plan.canCheckout) {
      throw new FulfillmentUnavailableException({
        message: plan.message || 'Some items cannot be delivered',
        unavailable: plan.unavailable,
        code: 'FULFILLMENT_UNAVAILABLE',
      });
    }

    const plannedLines = plan.packs.flatMap((p) => p.lines);
    const requoted = await this.quoteOnLines(plannedLines, market, {
      email: input.accountEmail,
      userId: input.userId,
    });
    if (requoted.discountPaise !== discountPaise) {
      discountPaise = requoted.discountPaise;
      appliedCode = requoted.appliedCode;
      plan = isIndiaCountry(countryCode)
        ? await this.allocation.buildPlan({
            lines: resolved,
            destPin: shipping.pincode.replace(/\D/g, '').slice(0, 6),
            discountPaise,
            marketId: market.id,
          })
        : await this.buildInternationalPlan({
            lines: resolved,
            destPostal: shipping.pincode,
            countryCode,
            market,
            discountPaise,
          });
      if (!plan.canCheckout) {
        throw new FulfillmentUnavailableException({
          message: plan.message || 'Some items cannot be delivered',
          unavailable: plan.unavailable,
          code: 'FULFILLMENT_UNAVAILABLE',
        });
      }
    }

    const totalPaise = plan.totalPaise;
    const orderNumber = this.nextOrderNumber();

    const order = await this.prisma.$transaction(
      async (tx) => {
        // Do not re-run Delhivery lane checks inside the txn — only re-verify ATP
        // for the warehouses already chosen by the outer plan.
        for (const pack of plan.packs) {
          for (const line of pack.lines) {
            const level = await tx.stockLevel.findUnique({
              where: {
                warehouseId_variantId: {
                  warehouseId: pack.warehouseId,
                  variantId: line.variantId,
                },
              },
            });
            const available = level
              ? Math.max(0, level.onHand - level.reserved)
              : 0;
            if (available < line.quantity) {
              throw new FulfillmentUnavailableException({
                message:
                  available <= 0
                    ? `${line.productName} (size ${line.size}) sold out while checking out`
                    : `${line.productName} (size ${line.size}): only ${available} left — bag has ${line.quantity}`,
                unavailable: [
                  {
                    key: line.key,
                    variantId: line.variantId,
                    productId: line.productId,
                    productName: line.productName,
                    imageUrl: line.imageUrl,
                    size: line.size,
                    quantity: line.quantity,
                    code: available <= 0 ? 'OOS' : 'QTY_EXCEEDS_ATP',
                    message:
                      available <= 0
                        ? 'Sold out'
                        : available === 1
                          ? `Only 1 left — bag has ${line.quantity}`
                          : `Only ${available} left — bag has ${line.quantity}`,
                    available,
                  },
                ],
                code: 'PLAN_STALE',
              });
            }
          }
        }

        for (const pack of plan.packs) {
          await this.inventory.reserve(
            tx,
            pack.lines.map((l) => ({
              variantId: l.variantId,
              quantity: l.quantity,
            })),
            pack.warehouseId,
          );
        }

        const whByKey = new Map<string, string>();
        for (const pack of plan.packs) {
          for (const line of pack.lines) {
            whByKey.set(line.key, pack.warehouseId);
          }
        }

        const created = await tx.order.create({
          data: {
            orderNumber,
            paymentEnv: this.providerRuntime.current().envClass,
            paymentMode: this.providerRuntime.current().payments.mode,
            userId: input.userId || null,
            email,
            phone: phone,
            status: OrderStatus.PENDING_PAYMENT,
            currency: presentmentCurrency,
            marketId: market.id,
            presentmentCurrency,
            chargeCurrency: presentmentCurrency,
            subtotalPaise,
            shippingListPaise: plan.shippingListPaise,
            shippingPaise: plan.shippingPaise,
            shippingDiscountPaise: plan.shippingDiscountPaise,
            discountPaise,
            totalPaise: plan.totalPaise,
            couponCode: appliedCode,
            shippingName: shipping.name,
            shippingLine1: shipping.line1,
            shippingLine2: shipping.line2 ?? null,
            shippingCity: shipping.city,
            shippingState: shipping.state,
            shippingPincode: shipping.pincode,
            fulfillmentWarehouseId: plan.packs[0]?.warehouseId ?? null,
            estimatedDeliveryDays: Math.max(
              ...plan.packs.map((p) => p.estimatedDays),
              0,
            ),
            fulfillmentPlanJson: {
              ...plan,
              countryCode,
              marketHandle: market.handle,
              presentmentCurrency,
            },
            items: {
              create: resolved.map((r) => ({
                variantId: r.variantId,
                productId: r.productId,
                productName: r.productName,
                imageUrl: r.imageUrl,
                size: r.size,
                quantity: r.quantity,
                unitPaise: r.unitPaise,
                compareAtPaise: r.compareAtPaise,
                fulfillmentWarehouseId: whByKey.get(r.key) ?? null,
              })),
            },
          },
          include: { items: true },
        });

        const itemByKey = new Map(
          created.items.map((i) => [
            this.lineKey(i.productId || '', i.size),
            i,
          ]),
        );

        for (const pack of plan.packs) {
          await tx.fulfillmentPack.create({
            data: {
              orderId: created.id,
              sequence: pack.sequence,
              warehouseId: pack.warehouseId,
              status: 'PLANNED',
              estimatedDays: pack.estimatedDays,
              shippingListPaise: pack.shippingListPaise,
              shippingPaise: pack.shippingPaise,
              lines: {
                create: pack.lines.map((l) => {
                  const item = itemByKey.get(l.key);
                  if (!item) {
                    throw new BadRequestException(
                      `Missing order item for ${l.key}`,
                    );
                  }
                  return {
                    orderItemId: item.id,
                    quantity: l.quantity,
                  };
                }),
              },
            },
          });
        }

        return tx.order.findUniqueOrThrow({
          where: { id: created.id },
          include: this.orderItemInclude,
        });
      },
      {
        timeout: 20_000,
        maxWait: 10_000,
      },
    );

    await this.prisma.orderStatusEvent.create({
      data: {
        orderId: order.id,
        status: OrderStatus.PENDING_PAYMENT,
        note:
          plan.packs.length > 1
            ? `Order placed · ${plan.packs.length} delivery packs`
            : 'Order placed',
      },
    });

    if (this.payments.paymentsDisabled()) {
      await this.markPaid(order.id, {
        paymentMethod: 'mock',
        razorpayPaymentId: `mock_${order.id}`,
      });
      const paid = await this.prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        include: this.orderItemInclude,
      });
      return {
        mockPaid: true as const,
        order: this.toPublicOrder(paid),
      };
    }

    const rz = await this.payments.createRazorpayOrder({
      amountPaise: totalPaise,
      currency: presentmentCurrency,
      receipt: orderNumber,
      notes: {
        orderId: order.id,
        orderNumber,
        market: market.handle,
        presentmentCurrency,
      },
    });

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        razorpayOrderId: rz.id,
        chargeCurrency: rz.currency,
        fxRateUsed:
          rz.currency !== presentmentCurrency
            ? market.pricing?.fixedRate
              ? 1 / market.pricing.fixedRate
              : null
            : null,
      },
    });

    return {
      mockPaid: false as const,
      order: this.toPublicOrder(order),
      razorpay: {
        keyId: this.payments.getPublicKeyId(),
        orderId: rz.id,
        amount: rz.amount,
        currency: rz.currency,
      },
    };
  }

  /**
   * Staff Create order (Shopify draft-like): builds a real PENDING_PAYMENT
   * order with reserved stock, optionally marks paid or creates a pay link.
   */
  async createStaffOrder(input: {
    items: CheckoutItemInput[];
    email: string;
    phone: string;
    shipping: ShippingInput;
    couponCode?: string;
    notes?: string;
    markPaidImmediately?: boolean;
    paymentMethod?: string;
    paymentReference?: string;
    createPaymentLink?: boolean;
    createdBy?: string | null;
  }) {
    await this.releaseExpiredPending(30);

    if (!input.items?.length) {
      throw new BadRequestException('Add at least one line item');
    }
    const email = input.email?.trim().toLowerCase() ?? '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new BadRequestException('Valid email required');
    }
    const countryCode =
      (input.shipping.countryCode ?? 'IN').trim().toUpperCase() || 'IN';
    const shipping = this.assertShipping(input.shipping, countryCode);
    const phone = this.assertStaffPhone(input.phone);
    if (!phone) {
      throw new BadRequestException(
        'Valid mobile number with country code required',
      );
    }

    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: { equals: email, mode: 'insensitive' } }, { phone }],
      },
      select: { id: true },
    });

    const resolved = await this.resolveCheckoutLines(input.items, undefined, {
      allowPriceOverride: true,
    });
    const subtotalPaise = resolved.reduce(
      (s, l) => s + l.unitPaise * l.quantity,
      0,
    );

    const primaryMarket = await this.markets.resolveRequired();
    const quoted = await this.quoteOnLines(resolved, primaryMarket, {
      email,
      userId: user?.id,
      couponCode: input.couponCode,
      allowExplicitCode: true,
    });
    let discountPaise = quoted.discountPaise;
    let appliedCode = quoted.appliedCode;

    const plan = await this.allocation.buildPlan({
      lines: resolved,
      destPin: shipping.pincode,
      discountPaise,
      marketId: primaryMarket.id,
    });
    if (!plan.canCheckout) {
      throw new FulfillmentUnavailableException({
        message: plan.message || 'Some items cannot be delivered',
        unavailable: plan.unavailable,
        code: 'FULFILLMENT_UNAVAILABLE',
      });
    }

    const totalPaise = plan.totalPaise;
    const orderNumber = this.nextOrderNumber();
    const staffNoteParts = [
      '[staff-order]',
      input.createdBy ? `Created by ${input.createdBy}` : null,
      input.notes?.trim() || null,
    ].filter(Boolean);
    const staffNotes = staffNoteParts.join('\n');

    const order = await this.prisma.$transaction(
      async (tx) => {
        for (const pack of plan.packs) {
          for (const line of pack.lines) {
            const level = await tx.stockLevel.findUnique({
              where: {
                warehouseId_variantId: {
                  warehouseId: pack.warehouseId,
                  variantId: line.variantId,
                },
              },
            });
            const available = level
              ? Math.max(0, level.onHand - level.reserved)
              : 0;
            if (available < line.quantity) {
              throw new FulfillmentUnavailableException({
                message:
                  available <= 0
                    ? `${line.productName} (size ${line.size}) sold out`
                    : `${line.productName} (size ${line.size}): only ${available} left — bag has ${line.quantity}`,
                unavailable: [
                  {
                    key: line.key,
                    variantId: line.variantId,
                    productId: line.productId,
                    productName: line.productName,
                    imageUrl: line.imageUrl,
                    size: line.size,
                    quantity: line.quantity,
                    code: available <= 0 ? 'OOS' : 'QTY_EXCEEDS_ATP',
                    message:
                      available <= 0
                        ? 'Sold out'
                        : available === 1
                          ? `Only 1 left — bag has ${line.quantity}`
                          : `Only ${available} left — bag has ${line.quantity}`,
                    available,
                  },
                ],
                code: 'PLAN_STALE',
              });
            }
          }
        }

        for (const pack of plan.packs) {
          await this.inventory.reserve(
            tx,
            pack.lines.map((l) => ({
              variantId: l.variantId,
              quantity: l.quantity,
            })),
            pack.warehouseId,
          );
        }

        const whByKey = new Map<string, string>();
        for (const pack of plan.packs) {
          for (const line of pack.lines) {
            whByKey.set(line.key, pack.warehouseId);
          }
        }

        const created = await tx.order.create({
          data: {
            orderNumber,
            paymentEnv: this.providerRuntime.current().envClass,
            paymentMode: this.providerRuntime.current().payments.mode,
            userId: user?.id ?? null,
            email,
            phone,
            status: OrderStatus.PENDING_PAYMENT,
            subtotalPaise,
            shippingListPaise: plan.shippingListPaise,
            shippingPaise: plan.shippingPaise,
            shippingDiscountPaise: plan.shippingDiscountPaise,
            discountPaise,
            totalPaise: plan.totalPaise,
            couponCode: appliedCode,
            notes: staffNotes,
            shippingName: shipping.name,
            shippingLine1: shipping.line1,
            shippingLine2: shipping.line2 ?? null,
            shippingCity: shipping.city,
            shippingState: shipping.state,
            shippingPincode: shipping.pincode,
            fulfillmentWarehouseId: plan.packs[0]?.warehouseId ?? null,
            estimatedDeliveryDays: Math.max(
              ...plan.packs.map((p) => p.estimatedDays),
              0,
            ),
            fulfillmentPlanJson: plan as unknown as Prisma.InputJsonValue,
            items: {
              create: resolved.map((r) => ({
                variantId: r.variantId,
                productId: r.productId,
                productName: r.productName,
                imageUrl: r.imageUrl,
                size: r.size,
                quantity: r.quantity,
                unitPaise: r.unitPaise,
                compareAtPaise: r.compareAtPaise,
                fulfillmentWarehouseId: whByKey.get(r.key) ?? null,
              })),
            },
          },
          include: { items: true },
        });

        const itemByKey = new Map(
          created.items.map((i) => [
            this.lineKey(i.productId || '', i.size),
            i,
          ]),
        );

        for (const pack of plan.packs) {
          await tx.fulfillmentPack.create({
            data: {
              orderId: created.id,
              sequence: pack.sequence,
              warehouseId: pack.warehouseId,
              status: 'PLANNED',
              estimatedDays: pack.estimatedDays,
              shippingListPaise: pack.shippingListPaise,
              shippingPaise: pack.shippingPaise,
              lines: {
                create: pack.lines.map((l) => {
                  const item = itemByKey.get(l.key);
                  if (!item) {
                    throw new BadRequestException(
                      `Missing order item for ${l.key}`,
                    );
                  }
                  return {
                    orderItemId: item.id,
                    quantity: l.quantity,
                  };
                }),
              },
            },
          });
        }

        return tx.order.findUniqueOrThrow({
          where: { id: created.id },
          include: this.orderItemInclude,
        });
      },
      { timeout: 20_000, maxWait: 10_000 },
    );

    await this.prisma.orderStatusEvent.create({
      data: {
        orderId: order.id,
        status: OrderStatus.PENDING_PAYMENT,
        note: 'Staff created order',
      },
    });

    if (input.markPaidImmediately) {
      await this.markPaid(order.id, {
        paymentMethod: input.paymentMethod?.trim() || 'manual',
        razorpayPaymentId: input.paymentReference?.trim() || undefined,
      });
      const paid = await this.adminGet(order.id);
      return { order: paid, paymentLinkUrl: null as string | null };
    }

    let paymentLinkUrl: string | null = null;
    if (!this.payments.paymentsDisabled()) {
      try {
        const rz = await this.payments.createRazorpayOrder({
          amountPaise: totalPaise,
          receipt: orderNumber,
          notes: { orderId: order.id, orderNumber, source: 'staff' },
        });
        await this.prisma.order.update({
          where: { id: order.id },
          data: { razorpayOrderId: rz.id },
        });
      } catch {
        /* Razorpay order optional — pay link / mark paid still usable */
      }

      if (input.createPaymentLink !== false) {
        try {
          const link = await this.payments.createPaymentLink({
            amountPaise: totalPaise,
            description: `YYEKAH order ${orderNumber}`,
            customer: {
              name: shipping.name,
              email,
              contact: phone,
            },
            notes: { orderId: order.id, orderNumber },
            notifyEmail: true,
            notifySms: true,
          });
          paymentLinkUrl = link.shortUrl;
          const noteLine = `Pay link: ${link.shortUrl}`;
          await this.prisma.order.update({
            where: { id: order.id },
            data: {
              paymentLinkUrl: link.shortUrl,
              notes: staffNotes ? `${staffNotes}\n${noteLine}` : noteLine,
            },
          });
        } catch {
          /* Pay link optional when Razorpay Links unavailable */
        }
      }
    }

    return {
      order: await this.adminGet(order.id),
      paymentLinkUrl,
    };
  }

  async adminMarkPaid(
    idOrNumber: string,
    opts: { paymentMethod?: string; paymentReference?: string } = {},
  ) {
    const existing = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
      select: { id: true, status: true },
    });
    if (!existing) throw new NotFoundException('Order not found');
    if (existing.status !== OrderStatus.PENDING_PAYMENT) {
      throw new BadRequestException(
        `Cannot mark paid from status ${existing.status}`,
      );
    }
    await this.markPaid(existing.id, {
      paymentMethod: opts.paymentMethod?.trim() || 'manual',
      razorpayPaymentId: opts.paymentReference?.trim() || undefined,
    });
    return this.adminGet(existing.id);
  }

  async adminCreatePaymentLink(idOrNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new BadRequestException('Pay link only for unpaid orders');
    }
    if (this.payments.paymentsDisabled()) {
      throw new BadRequestException('Razorpay is not configured');
    }
    if (!order.razorpayOrderId) {
      const rz = await this.payments.createRazorpayOrder({
        amountPaise: order.totalPaise,
        receipt: order.orderNumber,
        notes: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          source: 'staff',
        },
      });
      await this.prisma.order.update({
        where: { id: order.id },
        data: { razorpayOrderId: rz.id },
      });
    }
    const link = await this.payments.createPaymentLink({
      amountPaise: order.totalPaise,
      description: `YYEKAH order ${order.orderNumber}`,
      customer: {
        name: order.shippingName || undefined,
        email: order.email,
        contact: order.phone || undefined,
      },
      notes: { orderId: order.id, orderNumber: order.orderNumber },
      notifyEmail: true,
      notifySms: true,
    });
    const noteLine = `Pay link: ${link.shortUrl}`;
    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        paymentLinkUrl: link.shortUrl,
        notes: order.notes ? `${order.notes}\n${noteLine}` : noteLine,
      },
    });
    return {
      paymentLinkUrl: link.shortUrl,
      order: await this.adminGet(order.id),
    };
  }

  async markPaidByOrderId(params: {
    orderId: string;
    razorpayPaymentId?: string;
    paymentMethod?: string;
  }) {
    return this.markPaid(params.orderId, {
      paymentMethod: params.paymentMethod ?? 'razorpay',
      razorpayPaymentId: params.razorpayPaymentId,
    });
  }

  /** Release reserved stock for all packs (or legacy single WH). */
  private async releaseOrderStock(
    tx: Prisma.TransactionClient,
    order: {
      id: string;
      fulfillmentWarehouseId: string | null;
      items: { variantId: string | null; quantity: number }[];
    },
  ) {
    const packs = await tx.fulfillmentPack.findMany({
      where: { orderId: order.id },
      include: {
        lines: { include: { orderItem: true } },
      },
    });
    if (packs.length) {
      for (const pack of packs) {
        const lines = pack.lines
          .filter((l) => l.orderItem.variantId)
          .map((l) => ({
            variantId: l.orderItem.variantId as string,
            quantity: l.quantity,
          }));
        if (lines.length) {
          await this.inventory.release(tx, lines, pack.warehouseId);
        }
      }
      return;
    }
    const lines = order.items
      .filter((i) => i.variantId)
      .map((i) => ({
        variantId: i.variantId as string,
        quantity: i.quantity,
      }));
    if (lines.length) {
      await this.inventory.release(tx, lines, order.fulfillmentWarehouseId);
    }
  }

  private async commitOrderStock(
    tx: Prisma.TransactionClient,
    order: {
      id: string;
      fulfillmentWarehouseId: string | null;
      items: { variantId: string | null; quantity: number }[];
    },
  ) {
    const packs = await tx.fulfillmentPack.findMany({
      where: { orderId: order.id },
      include: {
        lines: { include: { orderItem: true } },
      },
    });
    if (packs.length) {
      for (const pack of packs) {
        if (
          pack.status === FulfillmentPackStatus.EXCEPTION ||
          pack.status === FulfillmentPackStatus.CANCELLED
        ) {
          continue;
        }
        const toCommit = pack.lines
          .filter((l) => l.orderItem.variantId && packLineShippableQty(l) > 0)
          .map((l) => ({
            variantId: l.orderItem.variantId as string,
            quantity: packLineShippableQty(l),
          }));
        if (toCommit.length) {
          await this.inventory.commit(tx, toCommit, pack.warehouseId);
        }
        const toRelease = pack.lines
          .filter((l) => l.orderItem.variantId && (l.failedQty ?? 0) > 0)
          .map((l) => ({
            variantId: l.orderItem.variantId as string,
            quantity: l.failedQty,
          }));
        if (toRelease.length) {
          await this.inventory.release(tx, toRelease, pack.warehouseId);
        }
      }
      return;
    }
    const lines = order.items
      .filter((i) => i.variantId)
      .map((i) => ({
        variantId: i.variantId as string,
        quantity: i.quantity,
      }));
    if (lines.length) {
      await this.inventory.commit(tx, lines, order.fulfillmentWarehouseId);
    }
  }

  async markPaid(
    orderId: string,
    opts: {
      paymentMethod?: string;
      razorpayPaymentId?: string;
      razorpayOrderId?: string;
    } = {},
  ) {
    const result = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`
        SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE
      `;
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: this.orderItemInclude,
        });
        if (!order) {
          throw new NotFoundException('Order not found');
        }
        if (
          order.status === OrderStatus.PAID ||
          order.status === OrderStatus.CONFIRMED ||
          order.status === OrderStatus.PACKED ||
          order.status === OrderStatus.PARTIALLY_SHIPPED ||
          order.status === OrderStatus.SHIPPED ||
          order.status === OrderStatus.DELIVERED
        ) {
          return { order, alreadyPaid: true };
        }

        const paymentId = opts.razorpayPaymentId ?? order.razorpayPaymentId;
        // Recover CANCELLED/FAILED when Razorpay already captured (cancel raced
        // after success, or auto-timeout before settle finished).
        const recoverableUnpaid =
          (order.status === OrderStatus.CANCELLED ||
            order.status === OrderStatus.FAILED_PAYMENT) &&
          !!paymentId;
        if (
          order.status !== OrderStatus.PENDING_PAYMENT &&
          !recoverableUnpaid
        ) {
          throw new BadRequestException(
            `Cannot mark paid from status ${order.status}`,
          );
        }

        await this.commitOrderStock(tx, order);
        if (order.couponCode) {
          try {
            await this.promotions.incrementUsageByCode(tx, order.couponCode);
          } catch (err) {
            this.logger.error(
              `Coupon usage increment failed after capture for ${order.orderNumber}: ${
                err instanceof Error ? err.message : err
              }`,
            );
          }
        }

        await tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.PAID,
            paidAt: new Date(),
            paymentMethod: opts.paymentMethod ?? order.paymentMethod,
            razorpayPaymentId: paymentId,
            razorpayOrderId: opts.razorpayOrderId ?? order.razorpayOrderId,
            ...(recoverableUnpaid
              ? {
                  notes: order.notes
                    ? `${order.notes}\nRecovered: marked paid after Razorpay capture`
                    : 'Recovered: marked paid after Razorpay capture',
                }
              : {}),
          },
        });
        await this.recordStatusEvent(
          tx,
          order.id,
          OrderStatus.PAID,
          recoverableUnpaid
            ? 'Payment captured (recovered from cancelled/failed)'
            : 'Payment captured',
        );
        const updated = await tx.order.findUniqueOrThrow({
          where: { id: order.id },
          include: this.orderItemInclude,
        });
        return { order: updated, alreadyPaid: false };
      },
      {
        // Neon + multi-pack stock commit + coupon lock can exceed default 5s
        timeout: 20_000,
        maxWait: 10_000,
      },
    );

    if (!result.alreadyPaid) {
      void this.notifications
        .sendOrderConfirmation({
          email: result.order.email,
          orderNumber: result.order.orderNumber,
          totalPaise: result.order.totalPaise,
          paidAt: result.order.paidAt,
          shippingName: result.order.shippingName,
          shippingCity: result.order.shippingCity,
          shippingPincode: result.order.shippingPincode,
          items: result.order.items.map((i) => ({
            productName: i.productName,
            size: i.size,
            quantity: i.quantity,
            unitPaise: i.unitPaise,
            imageUrl:
              i.imageUrl || i.variant?.product?.images?.[0]?.url || null,
          })),
        })
        .catch(() => {});
      void this.ensureInvoice(result.order.id).catch(() => {});
      void this.finance
        .postIn({
          amountPaise: result.order.totalPaise,
          label: `Payment · ${result.order.orderNumber}`,
          orderId: result.order.id,
          razorpayPaymentId: result.order.razorpayPaymentId ?? undefined,
        })
        .catch(async (err) => {
          // Retry once — paidAt without Ledger IN is a revenue mismatch.
          try {
            await this.finance.postIn({
              amountPaise: result.order.totalPaise,
              label: `Payment · ${result.order.orderNumber}`,
              orderId: result.order.id,
              razorpayPaymentId: result.order.razorpayPaymentId ?? undefined,
            });
          } catch {
            void this.alerts
              .emit({
                type: 'finance.ledger_in_missing',
                severity: 'danger',
                title: `Ledger IN missing · ${result.order.orderNumber}`,
                href: `/finance`,
                payload: {
                  orderId: result.order.id,
                  error: err instanceof Error ? err.message : 'postIn failed',
                },
              })
              .catch(() => {});
          }
        });
      void this.alerts
        .emit({
          type: 'order.paid',
          severity: 'info',
          title: `Paid ${result.order.orderNumber}`,
          href: `/orders/${result.order.id}`,
          payload: {
            orderId: result.order.id,
            totalPaise: result.order.totalPaise,
          },
        })
        .catch(() => {});
    }

    return result.order;
  }

  /** Generate invoice PDF, upload to S3, persist URL on order. */
  private async invoicePayload(order: {
    orderNumber: string;
    taxInvoiceNumber?: string | null;
    email: string;
    phone: string | null;
    status: string;
    paymentMethod: string | null;
    razorpayPaymentId: string | null;
    paidAt: Date | null;
    createdAt: Date;
    subtotalPaise: number;
    shippingPaise: number;
    discountPaise: number;
    totalPaise: number;
    couponCode: string | null;
    shippingName: string | null;
    shippingLine1: string | null;
    shippingLine2: string | null;
    shippingCity: string | null;
    shippingState: string | null;
    shippingPincode: string | null;
    items: {
      productId: string | null;
      productName: string;
      size: string;
      quantity: number;
      unitPaise: number;
    }[];
  }) {
    const productIds = [
      ...new Set(
        order.items
          .map((i) => i.productId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const products = productIds.length
      ? await this.prisma.product.findMany({
          where: { id: { in: productIds } },
          select: { id: true, hsnCode: true, gstRateBps: true },
        })
      : [];
    const byId = new Map(products.map((p) => [p.id, p]));
    return {
      ...order,
      taxInvoiceNumber: order.taxInvoiceNumber ?? null,
      items: order.items.map((i) => {
        const p = i.productId ? byId.get(i.productId) : undefined;
        return {
          productName: i.productName,
          size: i.size,
          quantity: i.quantity,
          unitPaise: i.unitPaise,
          hsnCode: p?.hsnCode ?? null,
          gstRateBps: p?.gstRateBps ?? null,
        };
      }),
    };
  }

  async ensureInvoice(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (
      order.status === OrderStatus.PENDING_PAYMENT ||
      order.status === OrderStatus.FAILED_PAYMENT ||
      (!order.paidAt && order.status === OrderStatus.CANCELLED)
    ) {
      throw new BadRequestException('Invoice not available for this order');
    }

    let taxInvoiceNumber = order.taxInvoiceNumber;
    if (!taxInvoiceNumber) {
      taxInvoiceNumber = await this.allocateTaxInvoiceNumber();
      await this.prisma.order.update({
        where: { id: order.id },
        data: { taxInvoiceNumber },
      });
    }

    const store = await this.settings.get();
    const defaultGstRateBps = await resolveDefaultGstRateBps(
      this.prisma,
      order.marketId,
    );
    const gstOpts = { ...DEFAULT_GST_BREAKUP_OPTS, defaultGstRateBps };
    const pdf = await renderInvoicePdf(
      await this.invoicePayload({ ...order, taxInvoiceNumber }),
      store,
      gstOpts,
    );
    const key = `invoices/${order.orderNumber.replace(/[^a-zA-Z0-9-]/g, '')}.pdf`;
    const uploaded = await this.media.uploadObject({
      key,
      body: pdf,
      contentType: 'application/pdf',
    });

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        invoiceKey: key,
        invoiceUrl: uploaded.publicUrl,
        taxInvoiceNumber,
      },
    });

    return {
      pdf,
      invoiceUrl: uploaded.publicUrl,
      invoiceKey: key,
      mock: uploaded.mock,
      taxInvoiceNumber,
    };
  }

  /** Allocate next FY sequential tax invoice number (idempotent per order via caller). */
  private async allocateTaxInvoiceNumber(): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.storeSettings.update({
        where: { id: 'default' },
        data: { invoiceNextSeq: { increment: 1 } },
      });
      const seq = Math.max(1, (row.invoiceNextSeq || 1) - 1);
      return formatSequentialInvoice(seq);
    });
  }

  /** Always returns a PDF buffer for direct download (never redirect to HTML). */
  async getInvoicePdf(orderNumber: string, email: string) {
    const proof = email?.trim();
    if (!proof) {
      throw new UnauthorizedException(
        'Email is required to download this invoice',
      );
    }
    const order = await this.prisma.order.findUnique({
      where: { orderNumber },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.email.toLowerCase() !== proof.toLowerCase()) {
      throw new NotFoundException('Order not found');
    }
    return this.buildInvoicePdf(order);
  }

  async getInvoiceForUser(userId: string, orderNumber: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    const order = await this.prisma.order.findUnique({
      where: { orderNumber },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    const owns =
      order.userId === userId ||
      (!!user.email && order.email.toLowerCase() === user.email.toLowerCase());
    if (!owns) throw new NotFoundException('Order not found');

    return this.buildInvoicePdf(order);
  }

  async getInvoiceForAdmin(idOrNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    return this.buildInvoicePdf(order);
  }

  async getInvoiceHtmlForAdmin(
    idOrNumber: string,
    paper: 'a4' | 'thermal' = 'a4',
  ) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    const unpaid =
      order.status === OrderStatus.PENDING_PAYMENT ||
      order.status === OrderStatus.FAILED_PAYMENT ||
      (!order.paidAt && order.status === OrderStatus.CANCELLED);
    if (unpaid) {
      throw new BadRequestException(
        'Invoice is available after payment is confirmed',
      );
    }
    let taxInvoiceNumber = order.taxInvoiceNumber;
    if (!taxInvoiceNumber) {
      taxInvoiceNumber = await this.allocateTaxInvoiceNumber();
      await this.prisma.order.update({
        where: { id: order.id },
        data: { taxInvoiceNumber },
      });
    }
    const store = await this.settings.get();
    const defaultGstRateBps = await resolveDefaultGstRateBps(
      this.prisma,
      order.marketId,
    );
    const gstOpts = { ...DEFAULT_GST_BREAKUP_OPTS, defaultGstRateBps };
    return renderInvoiceHtml(
      await this.invoicePayload({ ...order, taxInvoiceNumber }),
      store,
      gstOpts,
      paper,
    );
  }

  private async buildInvoicePdf(order: {
    id: string;
    orderNumber: string;
    taxInvoiceNumber?: string | null;
    email: string;
    phone: string | null;
    status: OrderStatus;
    paymentMethod: string | null;
    razorpayPaymentId: string | null;
    paidAt: Date | null;
    createdAt: Date;
    subtotalPaise: number;
    shippingPaise: number;
    discountPaise: number;
    totalPaise: number;
    couponCode: string | null;
    shippingName: string | null;
    shippingLine1: string | null;
    shippingLine2: string | null;
    shippingCity: string | null;
    shippingState: string | null;
    shippingPincode: string | null;
    invoiceKey: string | null;
    invoiceUrl: string | null;
    marketId?: string | null;
    items: {
      productId: string | null;
      productName: string;
      size: string;
      quantity: number;
      unitPaise: number;
    }[];
  }) {
    // Tax invoice is available once paid — including cancelled / partial-fail orders.
    const unpaid =
      order.status === OrderStatus.PENDING_PAYMENT ||
      order.status === OrderStatus.FAILED_PAYMENT ||
      (!order.paidAt && order.status === OrderStatus.CANCELLED);
    if (unpaid) {
      throw new BadRequestException(
        'Invoice is available after payment is confirmed',
      );
    }

    let taxInvoiceNumber = order.taxInvoiceNumber;
    if (!taxInvoiceNumber) {
      taxInvoiceNumber = await this.allocateTaxInvoiceNumber();
      await this.prisma.order.update({
        where: { id: order.id },
        data: { taxInvoiceNumber },
      });
      order = { ...order, taxInvoiceNumber };
    }

    const store = await this.settings.get();
    const defaultGstRateBps = await resolveDefaultGstRateBps(
      this.prisma,
      order.marketId,
    );
    const gstOpts = { ...DEFAULT_GST_BREAKUP_OPTS, defaultGstRateBps };
    const pdf = await renderInvoicePdf(
      await this.invoicePayload(order),
      store,
      gstOpts,
    );

    // Persist PDF URL if missing or still pointing at legacy HTML — don't block download.
    const needsUpload =
      !order.invoiceKey ||
      !order.invoiceUrl ||
      !order.invoiceKey.endsWith('.pdf');
    if (needsUpload) {
      try {
        const key = `invoices/${order.orderNumber.replace(/[^a-zA-Z0-9-]/g, '')}.pdf`;
        const uploaded = await this.media.uploadObject({
          key,
          body: pdf,
          contentType: 'application/pdf',
        });
        if (uploaded.publicUrl) {
          await this.prisma.order.update({
            where: { id: order.id },
            data: { invoiceKey: key, invoiceUrl: uploaded.publicUrl },
          });
        }
      } catch {
        // Download still succeeds; storage is best-effort.
      }
    }

    return { pdf, filename: invoiceDownloadFilename(order.orderNumber) };
  }

  /**
   * Shopper dismissed Razorpay Checkout or payment failed —
   * release reserved stock and cancel PENDING_PAYMENT (idempotent).
   */
  async cancelPendingPayment(params: {
    razorpayOrderId?: string;
    orderNumber?: string;
    userId?: string;
    email?: string;
    failed?: boolean;
  }) {
    if (!params.razorpayOrderId && !params.orderNumber) {
      throw new BadRequestException('razorpayOrderId or orderNumber required');
    }

    const order = await this.prisma.order.findFirst({
      where: {
        OR: [
          ...(params.razorpayOrderId
            ? [{ razorpayOrderId: params.razorpayOrderId }]
            : []),
          ...(params.orderNumber ? [{ orderNumber: params.orderNumber }] : []),
        ],
      },
      include: this.orderItemInclude,
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (params.userId || params.email) {
      const owns =
        (params.userId && order.userId === params.userId) ||
        (!!params.email &&
          order.email.toLowerCase() === params.email.trim().toLowerCase());
      if (!owns) {
        throw new NotFoundException('Order not found');
      }
    }

    if (
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.FAILED_PAYMENT
    ) {
      return {
        ok: true as const,
        alreadyCancelled: true,
        orderNumber: order.orderNumber,
      };
    }

    if (
      order.status === OrderStatus.PAID ||
      order.status === OrderStatus.CONFIRMED ||
      order.status === OrderStatus.PACKED ||
      order.status === OrderStatus.PARTIALLY_SHIPPED ||
      order.status === OrderStatus.SHIPPED ||
      order.status === OrderStatus.DELIVERED
    ) {
      return {
        ok: true as const,
        alreadyPaid: true,
        orderNumber: order.orderNumber,
        status: order.status,
      };
    }

    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new BadRequestException(
        `Cannot cancel payment from status ${order.status}`,
      );
    }

    const nextStatus = params.failed
      ? OrderStatus.FAILED_PAYMENT
      : OrderStatus.CANCELLED;
    const note = params.failed
      ? 'Payment failed — hold released'
      : 'Payment cancelled — Razorpay checkout closed';

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE
      `;
      const locked = await tx.order.findUnique({ where: { id: order.id } });
      if (!locked) throw new NotFoundException('Order not found');
      if (
        locked.status === OrderStatus.PAID ||
        locked.status === OrderStatus.CONFIRMED ||
        locked.status === OrderStatus.PACKED ||
        locked.status === OrderStatus.SHIPPED ||
        locked.status === OrderStatus.DELIVERED
      ) {
        return { skippedPaid: true as const };
      }
      if (
        locked.status === OrderStatus.CANCELLED ||
        locked.status === OrderStatus.FAILED_PAYMENT
      ) {
        return { skippedDone: true as const };
      }
      if (locked.status !== OrderStatus.PENDING_PAYMENT) {
        throw new BadRequestException(
          `Cannot cancel payment from status ${locked.status}`,
        );
      }

      await this.releaseOrderStock(tx, order);
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: nextStatus,
          notes: order.notes ? `${order.notes}\n${note}` : note,
        },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: order.id,
          status: nextStatus,
          note,
        },
      });
      return { skippedPaid: false as const, skippedDone: false as const };
    });

    if (result.skippedPaid) {
      return {
        ok: true as const,
        alreadyPaid: true,
        orderNumber: order.orderNumber,
        status: OrderStatus.PAID,
      };
    }

    return {
      ok: true as const,
      cancelled: true,
      orderNumber: order.orderNumber,
    };
  }

  /** Release reserved stock for abandoned PENDING_PAYMENT orders. */
  async releaseExpiredPending(maxAgeMinutes = 30): Promise<number> {
    const cutoff = new Date(Date.now() - maxAgeMinutes * 60 * 1000);
    const staffGraceCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const stale = await this.prisma.order.findMany({
      where: {
        status: OrderStatus.PENDING_PAYMENT,
        createdAt: { lt: cutoff },
      },
      include: this.orderItemInclude,
      take: 50,
    });

    let released = 0;
    for (const order of stale) {
      const isStaff = (order.notes ?? '').includes('[staff-order]');
      if (isStaff && order.createdAt > staffGraceCutoff) {
        continue;
      }
      try {
        const did = await this.prisma.$transaction(async (tx) => {
          await tx.$executeRaw`
            SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE
          `;
          const locked = await tx.order.findUnique({
            where: { id: order.id },
          });
          if (!locked || locked.status !== OrderStatus.PENDING_PAYMENT) {
            return false;
          }
          await this.releaseOrderStock(tx, order);
          await tx.order.update({
            where: { id: order.id },
            data: {
              status: OrderStatus.CANCELLED,
              notes: order.notes
                ? `${order.notes}\nAuto-cancelled: payment timeout`
                : 'Auto-cancelled: payment timeout',
            },
          });
          await tx.orderStatusEvent.create({
            data: {
              orderId: order.id,
              status: OrderStatus.CANCELLED,
              note: 'Auto-cancelled: payment timeout',
            },
          });
          return true;
        });
        if (did) released += 1;
      } catch {
        // skip race with concurrent pay/cancel
      }
    }
    return released;
  }

  async markPaidByRazorpayOrderId(params: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    /** When set, must match the order bound to razorpayOrderId (anti cross-bind). */
    expectedOrderNumber?: string;
  }) {
    const order = await this.prisma.order.findFirst({
      where: { razorpayOrderId: params.razorpayOrderId },
    });
    if (!order) {
      throw new NotFoundException('Order not found for Razorpay id');
    }
    if (
      params.expectedOrderNumber &&
      params.expectedOrderNumber !== order.orderNumber
    ) {
      throw new BadRequestException(
        'Order number does not match this Razorpay payment',
      );
    }
    return this.markPaid(order.id, {
      paymentMethod: 'razorpay',
      razorpayPaymentId: params.razorpayPaymentId,
      razorpayOrderId: params.razorpayOrderId,
    });
  }

  /** Ownership-checked order lookup for POST /payments/settle. */
  async findPendingForSettle(params: {
    orderNumber?: string;
    razorpayOrderId?: string;
    userId: string;
    email?: string | null;
  }) {
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
    });
    if (!user) throw new UnauthorizedException('User not found');

    const order = await this.prisma.order.findFirst({
      where: {
        OR: [
          ...(params.orderNumber ? [{ orderNumber: params.orderNumber }] : []),
          ...(params.razorpayOrderId
            ? [{ razorpayOrderId: params.razorpayOrderId }]
            : []),
        ],
      },
    });
    if (!order) throw new NotFoundException('Order not found');

    const owns =
      order.userId === params.userId ||
      (!!user.email &&
        order.email.toLowerCase() === user.email.toLowerCase()) ||
      (!!params.email &&
        order.email.toLowerCase() === params.email.toLowerCase());
    if (!owns) throw new NotFoundException('Order not found');

    return order;
  }

  /** Authenticated shopper order detail — ownership by userId or account email. */
  async getForCustomer(userId: string, orderNumber: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    const order = await this.prisma.order.findUnique({
      where: { orderNumber },
      include: this.orderItemInclude,
    });
    if (!order) throw new NotFoundException('Order not found');

    const owns =
      order.userId === userId ||
      (!!user.email && order.email.toLowerCase() === user.email.toLowerCase());
    if (!owns) throw new NotFoundException('Order not found');

    await this.tracking.hydrateOrderShipments(order.id).catch(() => {});
    const fresh = await this.prisma.order.findUnique({
      where: { orderNumber },
      include: this.orderItemInclude,
    });
    return this.toPublicOrder(fresh ?? order);
  }

  private buildAdminOrderWhere(params: {
    status?: OrderStatus;
    statuses?: OrderStatus[];
    q?: string;
    warehouseId?: string | null;
    unassignedOnly?: boolean;
    dateFrom?: string;
    dateTo?: string;
    paymentStatus?: 'paid' | 'unpaid' | 'refunded';
    marketId?: string;
  }): Prisma.OrderWhereInput {
    const where: Prisma.OrderWhereInput = {};
    if (params.statuses?.length) {
      where.status = { in: params.statuses };
    } else if (params.status) {
      where.status = params.status;
    }
    if (params.unassignedOnly) {
      where.fulfillmentWarehouseId = null;
    } else if (params.warehouseId) {
      where.fulfillmentWarehouseId = params.warehouseId;
    }
    if (params.marketId) where.marketId = params.marketId;
    if (params.dateFrom || params.dateTo) {
      where.createdAt = {};
      if (params.dateFrom) {
        where.createdAt.gte = new Date(`${params.dateFrom}T00:00:00.000Z`);
      }
      if (params.dateTo) {
        where.createdAt.lte = new Date(`${params.dateTo}T23:59:59.999Z`);
      }
    }
    if (params.paymentStatus === 'unpaid') {
      where.status = OrderStatus.PENDING_PAYMENT;
    } else if (params.paymentStatus === 'paid') {
      where.status = {
        notIn: [
          OrderStatus.PENDING_PAYMENT,
          OrderStatus.FAILED_PAYMENT,
          OrderStatus.CANCELLED,
        ],
      };
    } else if (params.paymentStatus === 'refunded') {
      where.refundStatus = { not: RefundStatus.NONE };
    }
    if (params.q?.trim()) {
      const q = params.q.trim();
      where.OR = [
        { orderNumber: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { shippingName: { contains: q, mode: 'insensitive' } },
        { trackingNumber: { contains: q, mode: 'insensitive' } },
        {
          shipments: {
            some: { awbCode: { contains: q, mode: 'insensitive' } },
          },
        },
      ];
    }
    return where;
  }

  async adminList(params: {
    status?: OrderStatus;
    statuses?: OrderStatus[];
    q?: string;
    page?: number;
    pageSize?: number;
    sort?: 'newest' | 'oldest' | 'total_desc' | 'total_asc';
    warehouseId?: string | null;
    unassignedOnly?: boolean;
    dateFrom?: string;
    dateTo?: string;
    paymentStatus?: 'paid' | 'unpaid' | 'refunded';
    marketId?: string;
  }) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
    const where = this.buildAdminOrderWhere(params);
    const orderBy: Prisma.OrderOrderByWithRelationInput =
      params.sort === 'oldest'
        ? { createdAt: 'asc' }
        : params.sort === 'total_desc'
          ? { totalPaise: 'desc' }
          : params.sort === 'total_asc'
            ? { totalPaise: 'asc' }
            : { createdAt: 'desc' };

    const [total, orders] = await this.prisma.$transaction([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        include: this.orderItemInclude,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const orderIds = orders.map((o) => o.id);
    const openCare =
      orderIds.length === 0
        ? []
        : await this.prisma.supportTicket.findMany({
            where: {
              orderId: { in: orderIds },
              status: {
                in: ['OPEN', 'IN_PROGRESS', 'AWAITING_SHIPMENT', 'RECEIVED'],
              },
            },
            select: { orderId: true, type: true, category: true },
          });
    const careByOrder = new Map<
      string,
      { returnOpen: boolean; refundOpen: boolean; cancelRequested: boolean }
    >();
    for (const id of orderIds) {
      careByOrder.set(id, {
        returnOpen: false,
        refundOpen: false,
        cancelRequested: false,
      });
    }
    for (const t of openCare) {
      const c = careByOrder.get(t.orderId);
      if (!c) continue;
      if (t.type === 'RETURN') c.returnOpen = true;
      if (t.type === 'REFUND_REQUEST') c.refundOpen = true;
      if (t.category === 'CANCEL_ORDER') c.cancelRequested = true;
    }

    return {
      items: orders.map((o) => {
        const pub = this.toPublicOrder(o);
        const care = careByOrder.get(o.id) ?? {
          returnOpen: false,
          refundOpen: false,
          cancelRequested: o.status === OrderStatus.CANCEL_REQUESTED,
        };
        if (o.status === OrderStatus.CANCEL_REQUESTED) {
          care.cancelRequested = true;
        }
        return { ...pub, care };
      }),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async adminExportCsv(params: {
    status?: OrderStatus;
    statuses?: OrderStatus[];
    q?: string;
    dateFrom?: string;
    dateTo?: string;
    paymentStatus?: 'paid' | 'unpaid' | 'refunded';
    marketId?: string;
    warehouseId?: string | null;
  }) {
    const where = this.buildAdminOrderWhere(params);
    const orders = await this.prisma.order.findMany({
      where,
      include: this.orderItemInclude,
      orderBy: { createdAt: 'desc' },
      take: 5000,
    });
    const header =
      'orderNumber,status,email,market,currency,totalPaise,paidAt,refundStatus,createdAt';
    const rows = orders.map((o) => {
      const m = (o as typeof o & { market?: { name: string } | null }).market;
      const cols = [
        o.orderNumber,
        o.status,
        o.email,
        m?.name ?? '',
        o.presentmentCurrency ?? o.currency,
        String(o.totalPaise),
        o.paidAt?.toISOString() ?? '',
        o.refundStatus,
        o.createdAt.toISOString(),
      ];
      return cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',');
    });
    return [header, ...rows].join('\n');
  }

  async adminGet(idOrNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
      include: this.orderItemInclude,
    });
    if (!order) throw new NotFoundException('Order not found');
    await this.tracking.hydrateOrderShipments(order.id).catch(() => {});
    const fresh = await this.prisma.order.findFirst({
      where: { id: order.id },
      include: this.orderItemInclude,
    });
    return this.toPublicOrder(fresh ?? order);
  }

  async adminUpdate(
    idOrNumber: string,
    patch: {
      status?: OrderStatus;
      trackingNumber?: string;
      courier?: string;
      notes?: string;
    },
  ) {
    const existing = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
      include: this.orderItemInclude,
    });
    if (!existing) throw new NotFoundException('Order not found');

    if (patch.status === OrderStatus.CANCELLED) {
      if (
        existing.status === OrderStatus.PENDING_PAYMENT ||
        existing.status === OrderStatus.PAID ||
        existing.status === OrderStatus.CONFIRMED
      ) {
        // Paid/confirmed: same money path as customer cancel (auto refund).
        if (
          existing.status === OrderStatus.PAID ||
          existing.status === OrderStatus.CONFIRMED
        ) {
          if (!existing.userId) {
            throw new BadRequestException(
              'Paid order has no customer — open a refund ticket from Support',
            );
          }
          await this.customerCancelOrder({
            userId: existing.userId,
            orderNumber: existing.orderNumber,
            reason: patch.notes?.trim() || 'Cancelled by staff',
          });
          return this.adminGet(existing.id);
        }

        await this.prisma.$transaction(async (tx) => {
          const lines = existing.items
            .filter((i) => i.variantId)
            .map((i) => ({
              variantId: i.variantId as string,
              quantity: i.quantity,
            }));
          await this.inventory.release(
            tx,
            lines,
            existing.fulfillmentWarehouseId,
          );
          await tx.order.update({
            where: { id: existing.id },
            data: {
              status: OrderStatus.CANCELLED,
              notes: patch.notes ?? existing.notes,
            },
          });
          await this.recordStatusEvent(
            tx,
            existing.id,
            OrderStatus.CANCELLED,
            'Order cancelled',
          );
        });
        const cancelled = await this.adminGet(existing.id);
        void this.notifications
          .sendOrderCancelled({
            email: existing.email,
            orderNumber: existing.orderNumber,
          })
          .catch(() => {});
        return cancelled;
      }
      throw new BadRequestException('Cannot cancel at this status');
    }

    if (patch.status && patch.status !== existing.status) {
      if (existing.status === OrderStatus.CANCELLED) {
        throw new BadRequestException('Order is cancelled');
      }
      if (existing.status === OrderStatus.CANCEL_REQUESTED) {
        throw new BadRequestException(
          'Customer requested cancellation — Support must confirm or reject it. Do not confirm or ship this order.',
        );
      }
      const allowed: Partial<Record<OrderStatus, OrderStatus[]>> = {
        [OrderStatus.PAID]: [OrderStatus.CONFIRMED],
        [OrderStatus.CONFIRMED]: [OrderStatus.PACKED, OrderStatus.SHIPPED],
        [OrderStatus.PACKED]: [OrderStatus.SHIPPED],
        [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED],
      };
      const nextOk = allowed[existing.status] ?? [];
      if (!nextOk.includes(patch.status)) {
        throw new BadRequestException(
          `Cannot move from ${existing.status} to ${patch.status}`,
        );
      }
      if (
        patch.status === OrderStatus.SHIPPED &&
        !(patch.trackingNumber ?? existing.trackingNumber)?.trim()
      ) {
        throw new BadRequestException('Tracking number required to ship');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      const data: Prisma.OrderUpdateInput = {
        status: patch.status,
        trackingNumber: patch.trackingNumber,
        courier: patch.courier,
        notes: patch.notes,
      };
      if (patch.status === OrderStatus.DELIVERED) {
        data.deliveredAt = new Date();
      }
      await tx.order.update({
        where: { id: existing.id },
        data,
      });
      if (patch.status && patch.status !== existing.status) {
        let note: string | undefined;
        if (patch.status === OrderStatus.SHIPPED && patch.trackingNumber) {
          note = `Shipped · AWB ${patch.trackingNumber}`;
        }
        await this.recordStatusEvent(tx, existing.id, patch.status, note);
        if (
          patch.status === OrderStatus.SHIPPED ||
          patch.status === OrderStatus.DELIVERED
        ) {
          const shipment = await tx.shipment.findFirst({
            where: { orderId: existing.id },
            orderBy: { createdAt: 'desc' },
          });
          if (shipment && shipment.status !== 'CANCELLED') {
            await tx.shipment.update({
              where: { id: shipment.id },
              data: { status: 'SHIPPED' },
            });
          }
        }
      }
    });
    const updated = await this.adminGet(existing.id);
    return updated;
  }

  async assignWarehouse(
    idOrNumber: string,
    warehouseId: string,
    reason: string,
    createdBy?: string | null,
  ) {
    const reasonTrim = reason?.trim();
    if (!reasonTrim || reasonTrim.length < 3) {
      throw new BadRequestException(
        'A reassignment reason is required (min 3 characters)',
      );
    }
    const existing = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
      include: { items: true },
    });
    if (!existing) throw new NotFoundException('Order not found');
    if (
      existing.status === OrderStatus.SHIPPED ||
      existing.status === OrderStatus.DELIVERED ||
      existing.status === OrderStatus.CANCELLED ||
      existing.status === OrderStatus.CANCEL_REQUESTED
    ) {
      throw new BadRequestException(
        existing.status === OrderStatus.CANCEL_REQUESTED
          ? 'Customer requested cancellation — do not reassign this order'
          : 'Cannot reassign warehouse after ship / deliver / cancel',
      );
    }
    if (existing.fulfillmentWarehouseId === warehouseId) {
      throw new BadRequestException(
        'Order is already assigned to this warehouse',
      );
    }
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, isActive: true },
    });
    if (!wh) throw new NotFoundException('Warehouse not found');
    const days = estimateDeliveryDays(
      wh.pincode,
      existing.shippingPincode || '',
    );

    const lines = existing.items
      .filter((i) => i.variantId)
      .map((i) => ({
        variantId: i.variantId as string,
        quantity: i.quantity,
      }));

    await this.prisma.$transaction(async (tx) => {
      if (lines.length && existing.fulfillmentWarehouseId) {
        if (existing.status === OrderStatus.PENDING_PAYMENT) {
          await this.inventory.release(
            tx,
            lines,
            existing.fulfillmentWarehouseId,
          );
          await this.inventory.reserve(tx, lines, warehouseId);
        } else if (
          existing.status === OrderStatus.PAID ||
          existing.status === OrderStatus.CONFIRMED ||
          existing.status === OrderStatus.PACKED
        ) {
          // Stock already committed at old WH — move onHand to new WH
          await this.inventory.restock(
            tx,
            lines,
            existing.fulfillmentWarehouseId,
          );
          await this.inventory.reserve(tx, lines, warehouseId);
          await this.inventory.commit(tx, lines, warehouseId);
        }
      } else if (lines.length && !existing.fulfillmentWarehouseId) {
        if (existing.status === OrderStatus.PENDING_PAYMENT) {
          await this.inventory.reserve(tx, lines, warehouseId);
        } else {
          await this.inventory.reserve(tx, lines, warehouseId);
          await this.inventory.commit(tx, lines, warehouseId);
        }
      }

      await tx.order.update({
        where: { id: existing.id },
        data: {
          fulfillmentWarehouseId: wh.id,
          estimatedDeliveryDays: days,
        },
      });
      await tx.warehouseReassignment.create({
        data: {
          orderId: existing.id,
          fromWarehouseId: existing.fulfillmentWarehouseId,
          toWarehouseId: wh.id,
          reason: reasonTrim,
          createdBy: createdBy ?? null,
        },
      });
      await tx.orderStatusEvent.create({
        data: {
          orderId: existing.id,
          status: existing.status,
          note: `Warehouse → ${wh.code}: ${reasonTrim}`,
        },
      });
    });
    return this.adminGet(existing.id);
  }

  /**
   * Shopper-initiated cancel.
   * Unpaid → release hold immediately.
   * Paid → Support cancel request (Finance refunds later — no auto Razorpay).
   */
  async customerCancelOrder(params: {
    userId: string;
    orderNumber: string;
    reason?: string;
  }) {
    let orderNumber = params.orderNumber;
    const existing = await this.prisma.order.findUnique({
      where: { orderNumber },
    });
    if (
      existing?.status === OrderStatus.PENDING_PAYMENT &&
      existing.razorpayOrderId
    ) {
      const paymentId = await this.payments.findCapturedPaymentId(
        existing.razorpayOrderId,
      );
      if (paymentId) {
        await this.markPaidByRazorpayOrderId({
          razorpayOrderId: existing.razorpayOrderId,
          razorpayPaymentId: paymentId,
        });
      }
    }

    const result = await this.cancelWorkflow.requestCancel(params);
    const updated = await this.prisma.order.findUnique({
      where: { id: result.order.id },
      include: this.orderItemInclude,
    });
    if (!updated) throw new NotFoundException('Order not found');

    if (updated.status === OrderStatus.CANCELLED) {
      const user = await this.prisma.user.findUnique({
        where: { id: params.userId },
      });
      const notifyEmail =
        (user?.email?.trim() && user.email.includes('@')
          ? user.email.trim()
          : null) || updated.email;
      void this.notifications
        .sendOrderCancelled({
          email: notifyEmail,
          orderNumber: updated.orderNumber,
        })
        .catch(() => {});
    }

    return this.toPublicOrder(updated);
  }

  async packingSlipHtml(idOrNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    const store = await this.settings.get();
    return renderPackingSlipHtml(order, store);
  }

  /** PENDING_PAYMENT orders older than N minutes (likely abandoned). */
  async pendingStuckCount(minutes = 30): Promise<number> {
    const cutoff = new Date(Date.now() - minutes * 60 * 1000);
    return this.prisma.order.count({
      where: {
        status: OrderStatus.PENDING_PAYMENT,
        createdAt: { lt: cutoff },
      },
    });
  }

  async counts(
    params: {
      warehouseId?: string | null;
      marketId?: string;
      dateFrom?: string;
      dateTo?: string;
    } = {},
  ) {
    const baseWhere = this.buildAdminOrderWhere({
      warehouseId: params.warehouseId,
      marketId: params.marketId,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
    });
    const [groups, pendingStuck] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['status'],
        where: baseWhere,
        _count: true,
      }),
      this.pendingStuckCount(30),
    ]);
    const map: Record<string, number> = {};
    for (const g of groups) map[g.status] = g._count;
    map.pendingStuck = pendingStuck;
    const n = (s: OrderStatus) => map[s] ?? 0;
    map.needsConfirmation = n(OrderStatus.PAID);
    map.needsFulfillment = n(OrderStatus.CONFIRMED);
    map.readyToShip = n(OrderStatus.PACKED);
    map.paymentAttention =
      n(OrderStatus.PENDING_PAYMENT) + n(OrderStatus.FAILED_PAYMENT);
    map.inTransit = n(OrderStatus.PARTIALLY_SHIPPED) + n(OrderStatus.SHIPPED);
    map.closed = n(OrderStatus.DELIVERED) + n(OrderStatus.CANCELLED);
    map.all = groups.reduce((sum, g) => sum + g._count, 0);
    return map;
  }
}
