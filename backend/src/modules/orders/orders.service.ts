import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { OrderStatus, Prisma, ProductStatus, RefundStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { FinanceService } from '../finance/finance.service';
import { InventoryService } from '../inventory/inventory.service';
import { MediaService } from '../media/media.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentsService } from '../payments/payments.service';
import { PromotionsService } from '../promotions/promotions.service';
import { SettingsService } from '../settings/settings.service';
import { DelhiveryApiService } from '../shipping/delhivery-api.service';
import { AllocationService } from '../shipping/allocation.service';
import { SupportService } from '../support/support.service';
import { AlertsService } from '../alerts/alerts.service';
import {
  buildOrderTimeline,
  formatPaymentMethod,
} from './order-timeline.util';
import { buildPackTimeline } from './pack-timeline.util';
import { renderPackingSlipHtml } from './packing-slip.util';
import { renderInvoicePdf, formatSequentialInvoice } from './invoice.util';
import { estimateDeliveryDays } from '../shipping/eta.util';
import { FulfillmentUnavailableException } from '../../common/errors/commerce.exceptions';

export type CheckoutItemInput = {
  productId: string;
  size: string;
  quantity: number;
};

export type ShippingInput = {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
};

@Injectable()
export class OrdersService {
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
    private readonly alerts: AlertsService,
  ) {}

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
      shipment:
        (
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
      trackingUrl: order.trackingNumber
        ? `https://www.delhivery.com/track/package/${encodeURIComponent(order.trackingNumber)}`
        : null,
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
            failIntentReason: p.failIntentReason ?? null,
            failIntentAt: p.failIntentAt?.toISOString() ?? null,
            failIntentRestock: Array.isArray(p.failIntentRestock)
              ? (p.failIntentRestock as { orderItemId: string; quantity: number }[])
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
      paidAt: order.paidAt,
      deliveredAt: order.deliveredAt,
      invoiceUrl: order.invoiceUrl,
      refundStatus: order.refundStatus,
      refundAmountPaise: order.refundAmountPaise,
      refundedAt: order.refundedAt,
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

  async resolveCheckoutLines(items: CheckoutItemInput[]) {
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

    for (const line of items) {
      if (line.quantity < 1) {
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
      const unitPaise = await this.promotions.effectivePricePaise({
        pricePaise: product.pricePaise,
        compareAtPaise: product.compareAtPaise,
        category: product.category,
        collection: product.collection,
      });
      const compareAtPaise = Math.max(
        product.compareAtPaise ?? product.pricePaise,
        unitPaise,
      );
      resolved.push({
        key: this.lineKey(product.id, variant.size),
        variantId: variant.id,
        productId: product.id,
        productName: product.name,
        imageUrl: product.images[0]?.url ?? null,
        size: variant.size,
        quantity: line.quantity,
        unitPaise,
        compareAtPaise,
      });
    }
    return resolved;
  }

  async previewFulfillmentPlan(input: {
    items: CheckoutItemInput[];
    pincode: string;
    couponCode?: string;
  }) {
    if (!input.items?.length) {
      throw new BadRequestException('Cart is empty');
    }
    const pin = (input.pincode ?? '').replace(/\D/g, '');
    if (!/^[1-9]\d{5}$/.test(pin)) {
      throw new BadRequestException('Valid 6-digit PIN code required');
    }
    const resolved = await this.resolveCheckoutLines(input.items);
    const subtotalPaise = resolved.reduce(
      (s, l) => s + l.unitPaise * l.quantity,
      0,
    );
    let discountPaise = 0;
    let appliedCode: string | null = null;
    const quoted = await this.promotions.resolveCheckoutDiscount(
      subtotalPaise,
      input.couponCode,
    );
    if (quoted) {
      discountPaise = quoted.discountPaise;
      appliedCode = quoted.coupon.code;
    }
    const plan = await this.allocation.buildPlan({
      lines: resolved,
      destPin: pin,
      discountPaise,
    });
    return { ...plan, couponCode: appliedCode };
  }

  private assertShipping(shipping: ShippingInput) {
    const name = shipping.name?.trim() ?? '';
    const line1 = shipping.line1?.trim() ?? '';
    const city = shipping.city?.trim() ?? '';
    const state = shipping.state?.trim() ?? '';
    const pin = (shipping.pincode ?? '').replace(/\D/g, '');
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
    if (!/^[1-9]\d{5}$/.test(pin)) {
      throw new BadRequestException('Valid 6-digit PIN code required');
    }
    return {
      ...shipping,
      name,
      line1,
      line2: shipping.line2?.trim() || undefined,
      city,
      state,
      pincode: pin,
    };
  }

  private assertCheckoutPhone(phone?: string) {
    if (!phone?.trim()) return undefined;
    const d = phone.replace(/\D/g, '');
    const national =
      d.length === 12 && d.startsWith('91')
        ? d.slice(2)
        : d.length === 10
          ? d
          : '';
    if (!/^[6-9]\d{9}$/.test(national)) {
      throw new BadRequestException('Valid 10-digit mobile required');
    }
    return `+91${national}`;
  }

  async createCheckoutSession(input: {
    items: CheckoutItemInput[];
    email: string;
    phone?: string;
    shipping: ShippingInput;
    couponCode?: string;
    userId?: string;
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
    const shipping = this.assertShipping(input.shipping);
    const phone = this.assertCheckoutPhone(input.phone);
    if (!phone) {
      throw new BadRequestException('Valid 10-digit mobile required');
    }

    const resolved = await this.resolveCheckoutLines(input.items);
    const subtotalPaise = resolved.reduce(
      (s, l) => s + l.unitPaise * l.quantity,
      0,
    );

    let discountPaise = 0;
    let appliedCode: string | null = null;
    const quoted = await this.promotions.resolveCheckoutDiscount(
      subtotalPaise,
      input.couponCode,
    );
    if (quoted) {
      discountPaise = quoted.discountPaise;
      appliedCode = quoted.coupon.code;
    }

    const plan = await this.allocation.buildPlan({
      lines: resolved,
      destPin: shipping.pincode,
      discountPaise,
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
              message: 'Stock or delivery changed — refresh bag',
              unavailable: [
                {
                  key: line.key,
                  variantId: line.variantId,
                  productId: line.productId,
                  productName: line.productName,
                  imageUrl: line.imageUrl,
                  size: line.size,
                  quantity: line.quantity,
                  code: 'OOS',
                  message: 'Out of stock',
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
          userId: input.userId || null,
          email,
          phone: phone,
          status: OrderStatus.PENDING_PAYMENT,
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
      receipt: orderNumber,
      notes: { orderId: order.id, orderNumber },
    });

    await this.prisma.order.update({
      where: { id: order.id },
      data: { razorpayOrderId: rz.id },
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
        const lines = pack.lines
          .filter((l) => l.orderItem.variantId)
          .map((l) => ({
            variantId: l.orderItem.variantId as string,
            quantity: l.quantity,
          }));
        if (lines.length) {
          await this.inventory.commit(tx, lines, pack.warehouseId);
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
    const result = await this.prisma.$transaction(async (tx) => {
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
        await this.promotions.incrementUsageByCode(tx, order.couponCode);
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
    }, {
      // Neon + multi-pack stock commit + coupon lock can exceed default 5s
      timeout: 20_000,
      maxWait: 10_000,
    });

    if (!result.alreadyPaid) {
      void this.notifications
        .sendOrderConfirmation({
          email: result.order.email,
          orderNumber: result.order.orderNumber,
          totalPaise: result.order.totalPaise,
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
  private async invoicePayload(
    order: {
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
    },
  ) {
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
          gstRateBps: p?.gstRateBps ?? 500,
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
    const pdf = await renderInvoicePdf(
      await this.invoicePayload({ ...order, taxInvoiceNumber }),
      store,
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
      throw new UnauthorizedException('Email is required to download this invoice');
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
      (!!user.email &&
        order.email.toLowerCase() === user.email.toLowerCase());
    if (!owns) throw new NotFoundException('Order not found');

    return this.buildInvoicePdf(order);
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
    const pdf = await renderInvoicePdf(await this.invoicePayload(order), store);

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

    return { pdf, filename: `invoice-${order.orderNumber}.pdf` };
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
          ...(params.orderNumber
            ? [{ orderNumber: params.orderNumber }]
            : []),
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
  }) {
    const order = await this.prisma.order.findFirst({
      where: { razorpayOrderId: params.razorpayOrderId },
    });
    if (!order) {
      throw new NotFoundException('Order not found for Razorpay id');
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
          ...(params.orderNumber
            ? [{ orderNumber: params.orderNumber }]
            : []),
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
      (!!user.email &&
        order.email.toLowerCase() === user.email.toLowerCase());
    if (!owns) throw new NotFoundException('Order not found');

    return this.toPublicOrder(order);
  }

  async adminList(params: {
    status?: OrderStatus;
    q?: string;
    page?: number;
    pageSize?: number;
    sort?: 'newest' | 'oldest' | 'total_desc' | 'total_asc';
    warehouseId?: string | null;
    unassignedOnly?: boolean;
  }) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 20));
    const where: Prisma.OrderWhereInput = {};
    if (params.status) where.status = params.status;
    if (params.unassignedOnly) {
      where.fulfillmentWarehouseId = null;
    } else if (params.warehouseId) {
      where.fulfillmentWarehouseId = params.warehouseId;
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

    return {
      items: orders.map((o) => this.toPublicOrder(o)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async adminGet(idOrNumber: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
      include: this.orderItemInclude,
    });
    if (!order) throw new NotFoundException('Order not found');
    return this.toPublicOrder(order);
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
      existing.status === OrderStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Cannot reassign warehouse after ship / deliver / cancel',
      );
    }
    if (existing.fulfillmentWarehouseId === warehouseId) {
      throw new BadRequestException('Order is already assigned to this warehouse');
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

  /** Shopper-initiated cancel with backend validation + refund when paid. */
  async customerCancelOrder(params: {
    userId: string;
    orderNumber: string;
    reason?: string;
  }) {
    const user = await this.prisma.user.findUnique({
      where: { id: params.userId },
    });
    if (!user) throw new NotFoundException('User not found');

    const order = await this.prisma.order.findUnique({
      where: { orderNumber: params.orderNumber },
      include: this.orderItemInclude,
    });
    if (!order) throw new NotFoundException('Order not found');

    const owns =
      order.userId === params.userId ||
      (user.email &&
        order.email.toLowerCase() === user.email.toLowerCase());
    if (!owns) throw new NotFoundException('Order not found');

    if (order.status === OrderStatus.CANCELLED) {
      return this.toPublicOrder(order);
    }

    const cancellable: OrderStatus[] = [
      OrderStatus.PENDING_PAYMENT,
      OrderStatus.PAID,
      OrderStatus.CONFIRMED,
    ];
    if (!cancellable.includes(order.status)) {
      throw new BadRequestException(
        `Cannot cancel order in ${order.status.replace(/_/g, ' ').toLowerCase()} status`,
      );
    }

    // If Razorpay already captured while order is still PENDING_PAYMENT,
    // promote to PAID first so we don't strand money against a cancelled order.
    if (
      order.status === OrderStatus.PENDING_PAYMENT &&
      order.razorpayOrderId
    ) {
      const paymentId = await this.payments.findCapturedPaymentId(
        order.razorpayOrderId,
      );
      if (paymentId) {
        await this.markPaidByRazorpayOrderId({
          razorpayOrderId: order.razorpayOrderId,
          razorpayPaymentId: paymentId,
        });
        const refreshed = await this.prisma.order.findUniqueOrThrow({
          where: { id: order.id },
          include: this.orderItemInclude,
        });
        Object.assign(order, refreshed);
      }
    }

    const needsRefund =
      order.status === OrderStatus.PAID ||
      order.status === OrderStatus.CONFIRMED;
    const reason = params.reason?.trim() || 'Customer requested cancellation';

    await this.prisma.$transaction(async (tx) => {
      const lines = order.items
        .filter((i) => i.variantId)
        .map((i) => ({
          variantId: i.variantId as string,
          quantity: i.quantity,
        }));
      if (order.status === OrderStatus.PENDING_PAYMENT) {
        await this.inventory.release(
          tx,
          lines,
          order.fulfillmentWarehouseId,
        );
      } else {
        await this.inventory.restock(
          tx,
          lines,
          order.fulfillmentWarehouseId,
        );
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.CANCELLED,
          notes: order.notes ? `${order.notes}\n${reason}` : reason,
          refundStatus: needsRefund ? RefundStatus.PENDING : RefundStatus.NONE,
          refundAmountPaise: needsRefund ? order.totalPaise : null,
        },
      });
      await this.recordStatusEvent(
        tx,
        order.id,
        OrderStatus.CANCELLED,
        needsRefund
          ? 'Order cancelled — refund initiated'
          : 'Order cancelled',
      );
    });

    if (needsRefund && order.razorpayPaymentId) {
      try {
        const refund = await this.payments.createRefund({
          paymentId: order.razorpayPaymentId,
          amountPaise: order.totalPaise,
          notes: { orderNumber: order.orderNumber },
        });
        await this.prisma.order.update({
          where: { id: order.id },
          data: {
            refundStatus: RefundStatus.COMPLETED,
            razorpayRefundId: refund.id,
            refundedAt: new Date(),
          },
        });
        await this.finance.postOut({
          amountPaise: order.totalPaise,
          label: `Cancel refund · ${order.orderNumber}`,
          orderId: order.id,
          razorpayRefundId: refund.id,
        });
        await this.finance.issueCreditNote({
          orderId: order.id,
          amountPaise: order.totalPaise,
          razorpayRefundId: refund.id,
          reason: `Cancel · ${order.orderNumber}`,
        });
      } catch {
        await this.prisma.order.update({
          where: { id: order.id },
          data: { refundStatus: RefundStatus.FAILED },
        });
        await this.support.openFailedCancelRefundTicket({
          userId: params.userId,
          orderId: order.id,
          orderNumber: order.orderNumber,
          amountPaise: order.totalPaise,
          detail:
            'Automatic cancel refund failed. Staff must approve and retry the refund.',
        });
      }
    } else if (needsRefund) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          refundStatus: RefundStatus.COMPLETED,
          refundedAt: new Date(),
        },
      });
      const mockId = `mock_cancel_${order.orderNumber}`;
      await this.finance.postOut({
        amountPaise: order.totalPaise,
        label: `Cancel refund · ${order.orderNumber}`,
        orderId: order.id,
        razorpayRefundId: mockId,
      });
      await this.finance.issueCreditNote({
        orderId: order.id,
        amountPaise: order.totalPaise,
        razorpayRefundId: mockId,
        reason: `Cancel · ${order.orderNumber}`,
      });
    }

    const updated = await this.prisma.order.findUnique({
      where: { id: order.id },
      include: this.orderItemInclude,
    });
    if (!updated) throw new NotFoundException('Order not found');

    const notifyEmail =
      (user.email?.trim() && user.email.includes('@')
        ? user.email.trim()
        : null) || order.email;
    void this.notifications
      .sendOrderCancelled({
        email: notifyEmail,
        orderNumber: order.orderNumber,
      })
      .catch(() => {});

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

  async counts() {
    const [groups, pendingStuck] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['status'],
        _count: true,
      }),
      this.pendingStuckCount(30),
    ]);
    const map: Record<string, number> = {};
    for (const g of groups) map[g.status] = g._count;
    map.pendingStuck = pendingStuck;
    return map;
  }
}
