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
import { SupportService } from '../support/support.service';
import { AlertsService } from '../alerts/alerts.service';
import {
  buildOrderTimeline,
  formatPaymentMethod,
} from './order-timeline.util';
import { renderPackingSlipHtml } from './packing-slip.util';
import { renderInvoicePdf } from './invoice.util';
import { estimateDeliveryDays } from '../shipping/eta.util';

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
        provider: true,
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
      shippingPaise: order.shippingPaise,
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
              provider: string;
            }[];
          }
        ).shipments?.[0] ?? null,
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
          variantId: row.variantId,
        };
      }),
    };
  }

  async createCheckoutSession(input: {
    items: CheckoutItemInput[];
    email: string;
    phone?: string;
    shipping: ShippingInput;
    couponCode?: string;
    userId?: string;
  }) {
    // Free stock locked by abandoned Razorpay checkouts
    await this.releaseExpiredPending(30);

    if (!input.items?.length) {
      throw new BadRequestException('Cart is empty');
    }
    if (!input.email?.includes('@')) {
      throw new BadRequestException('Valid email required');
    }

    const store = await this.settings.get();

    const resolved: {
      variantId: string;
      productId: string;
      productName: string;
      imageUrl: string | null;
      size: string;
      quantity: number;
      unitPaise: number;
    }[] = [];

    for (const line of input.items) {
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
      resolved.push({
        variantId: variant.id,
        productId: product.id,
        productName: product.name,
        imageUrl: product.images[0]?.url ?? null,
        size: variant.size,
        quantity: line.quantity,
        unitPaise,
      });
    }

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

    const afterDiscount = Math.max(0, subtotalPaise - discountPaise);
    const shippingPaise =
      afterDiscount >= store.freeShippingMinPaise
        ? 0
        : store.flatShippingPaise;
    const totalPaise = afterDiscount + shippingPaise;
    const orderNumber = this.nextOrderNumber();
    const stockLines = resolved.map((r) => ({
      variantId: r.variantId,
      quantity: r.quantity,
    }));

    const order = await this.prisma.$transaction(async (tx) => {
      const picked = await this.inventory.pickFulfillmentWarehouse({
        lines: stockLines,
        destPincode: input.shipping.pincode,
        tx,
      });
      await this.inventory.reserve(tx, stockLines, picked.warehouseId);

      return tx.order.create({
        data: {
          orderNumber,
          userId: input.userId || null,
          email: input.email.trim().toLowerCase(),
          phone: input.phone?.trim() || null,
          status: OrderStatus.PENDING_PAYMENT,
          subtotalPaise,
          shippingPaise,
          discountPaise,
          totalPaise,
          couponCode: appliedCode,
          shippingName: input.shipping.name,
          shippingLine1: input.shipping.line1,
          shippingLine2: input.shipping.line2,
          shippingCity: input.shipping.city,
          shippingState: input.shipping.state,
          shippingPincode: input.shipping.pincode,
          fulfillmentWarehouseId: picked.warehouseId,
          estimatedDeliveryDays: picked.estimatedDays,
          items: {
            create: resolved.map((r) => ({
              variantId: r.variantId,
              productId: r.productId,
              productName: r.productName,
              imageUrl: r.imageUrl,
              size: r.size,
              quantity: r.quantity,
              unitPaise: r.unitPaise,
            })),
          },
        },
        include: this.orderItemInclude,
      });
    });

    await this.prisma.orderStatusEvent.create({
      data: {
        orderId: order.id,
        status: OrderStatus.PENDING_PAYMENT,
        note: 'Order placed',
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
        order.status === OrderStatus.SHIPPED ||
        order.status === OrderStatus.DELIVERED
      ) {
        return { order, alreadyPaid: true };
      }
      if (order.status !== OrderStatus.PENDING_PAYMENT) {
        throw new BadRequestException(
          `Cannot mark paid from status ${order.status}`,
        );
      }

      const lines = order.items
        .filter((i) => i.variantId)
        .map((i) => ({
          variantId: i.variantId as string,
          quantity: i.quantity,
        }));
      await this.inventory.commit(
        tx,
        lines,
        order.fulfillmentWarehouseId,
      );
      if (order.couponCode) {
        await this.promotions.incrementUsageByCode(tx, order.couponCode);
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.PAID,
          paidAt: new Date(),
          paymentMethod: opts.paymentMethod ?? order.paymentMethod,
          razorpayPaymentId:
            opts.razorpayPaymentId ?? order.razorpayPaymentId,
          razorpayOrderId: opts.razorpayOrderId ?? order.razorpayOrderId,
        },
      });
      await this.recordStatusEvent(tx, order.id, OrderStatus.PAID, 'Payment captured');
      if (!order.fulfillmentWarehouseId) {
        const picked = await this.inventory.pickFulfillmentWarehouse({
          lines,
          destPincode: order.shippingPincode,
          tx,
        });
        if (picked.warehouseId) {
          await tx.order.update({
            where: { id: order.id },
            data: {
              fulfillmentWarehouseId: picked.warehouseId,
              estimatedDeliveryDays: picked.estimatedDays,
            },
          });
        }
      }
      const updated = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: this.orderItemInclude,
      });
      return { order: updated, alreadyPaid: false };
    });

    if (!result.alreadyPaid) {
      await this.notifications.sendOrderConfirmation({
        email: result.order.email,
        orderNumber: result.order.orderNumber,
        totalPaise: result.order.totalPaise,
      });
      void this.ensureInvoice(result.order.id).catch(() => {});
      void this.finance
        .postIn({
          amountPaise: result.order.totalPaise,
          label: `Payment · ${result.order.orderNumber}`,
          orderId: result.order.id,
          razorpayPaymentId: result.order.razorpayPaymentId ?? undefined,
        })
        .catch(() => {});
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
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.FAILED_PAYMENT
    ) {
      throw new BadRequestException('Invoice not available for this order');
    }

    const store = await this.settings.get();
    const pdf = await renderInvoicePdf(await this.invoicePayload(order), store);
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
      },
    });

    return {
      pdf,
      invoiceUrl: uploaded.publicUrl,
      invoiceKey: key,
      mock: uploaded.mock,
    };
  }

  /** Always returns a PDF buffer for direct download (never redirect to HTML). */
  async getInvoicePdf(orderNumber: string, email?: string) {
    const order = await this.prisma.order.findUnique({
      where: { orderNumber },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (
      email &&
      order.email.toLowerCase() !== email.trim().toLowerCase()
    ) {
      throw new NotFoundException('Order not found');
    }
    if (
      order.status === OrderStatus.PENDING_PAYMENT ||
      order.status === OrderStatus.CANCELLED ||
      order.status === OrderStatus.FAILED_PAYMENT
    ) {
      throw new BadRequestException('Invoice not available yet');
    }

    const store = await this.settings.get();
    const pdf = await renderInvoicePdf(await this.invoicePayload(order), store);

    // Persist PDF URL if missing or still pointing at legacy HTML
    const needsUpload =
      !order.invoiceKey ||
      !order.invoiceUrl ||
      !order.invoiceKey.endsWith('.pdf');
    if (needsUpload) {
      const key = `invoices/${order.orderNumber.replace(/[^a-zA-Z0-9-]/g, '')}.pdf`;
      const uploaded = await this.media.uploadObject({
        key,
        body: pdf,
        contentType: 'application/pdf',
      });
      await this.prisma.order.update({
        where: { id: order.id },
        data: { invoiceKey: key, invoiceUrl: uploaded.publicUrl },
      });
    }

    return { pdf, filename: `invoice-${order.orderNumber}.pdf` };
  }

  async getInvoiceForUser(userId: string, orderNumber: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    const email = user.email || undefined;
    return this.getInvoicePdf(orderNumber, email);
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

      const lines = order.items
        .filter((i) => i.variantId)
        .map((i) => ({
          variantId: i.variantId as string,
          quantity: i.quantity,
        }));
      await this.inventory.release(
        tx,
        lines,
        order.fulfillmentWarehouseId,
      );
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
          const lines = order.items
            .filter((i) => i.variantId)
            .map((i) => ({
              variantId: i.variantId as string,
              quantity: i.quantity,
            }));
          await this.inventory.release(
            tx,
            lines,
            order.fulfillmentWarehouseId,
          );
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

  async getByOrderNumber(orderNumber: string, email?: string) {
    const proof = email?.trim();
    if (!proof) {
      throw new UnauthorizedException('Email is required to view this order');
    }
    const order = await this.prisma.order.findUnique({
      where: { orderNumber },
      include: this.orderItemInclude,
    });
    if (!order) {
      throw new NotFoundException('Order not found');
    }
    if (order.email.toLowerCase() !== proof.toLowerCase()) {
      throw new NotFoundException('Order not found');
    }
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
        await this.prisma.$transaction(async (tx) => {
          const lines = existing.items
            .filter((i) => i.variantId)
            .map((i) => ({
              variantId: i.variantId as string,
              quantity: i.quantity,
            }));
          if (existing.status === OrderStatus.PENDING_PAYMENT) {
            await this.inventory.release(
              tx,
              lines,
              existing.fulfillmentWarehouseId,
            );
          } else {
            await this.inventory.restock(
              tx,
              lines,
              existing.fulfillmentWarehouseId,
            );
          }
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
        return this.adminGet(existing.id);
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
      }
    });
    return this.adminGet(existing.id);
  }

  async assignWarehouse(idOrNumber: string, warehouseId: string) {
    const existing = await this.prisma.order.findFirst({
      where: {
        OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      },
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
    const wh = await this.prisma.warehouse.findFirst({
      where: { id: warehouseId, isActive: true },
    });
    if (!wh) throw new NotFoundException('Warehouse not found');
    const days = estimateDeliveryDays(
      wh.pincode,
      existing.shippingPincode || '',
    );
    await this.prisma.order.update({
      where: { id: existing.id },
      data: {
        fulfillmentWarehouseId: wh.id,
        estimatedDeliveryDays: days,
      },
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
      await this.finance.postOut({
        amountPaise: order.totalPaise,
        label: `Cancel refund · ${order.orderNumber}`,
        orderId: order.id,
        razorpayRefundId: `mock_cancel_${order.orderNumber}`,
      });
    }

    const updated = await this.prisma.order.findUnique({
      where: { id: order.id },
      include: this.orderItemInclude,
    });
    if (!updated) throw new NotFoundException('Order not found');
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
