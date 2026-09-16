import {
  BadRequestException,
  Controller,
  Headers,
  Logger,
  Post,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/auth/public.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { OrdersService } from '../orders/orders.service';
import { PaymentsService } from './payments.service';

@Controller('webhooks')
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);

  constructor(
    private readonly payments: PaymentsService,
    private readonly orders: OrdersService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @SkipThrottle()
  @Post('razorpay')
  async razorpay(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature?: string,
  ) {
    if (!signature) {
      throw new BadRequestException('Missing X-Razorpay-Signature header');
    }
    const raw = req.rawBody;
    if (!raw) {
      throw new BadRequestException('Raw body required for webhook HMAC');
    }
    if (!this.payments.verifyWebhookSignature(raw, signature)) {
      throw new BadRequestException(
        'Invalid signature — RAZORPAY_WEBHOOK_SECRET must match the secret set on this webhook in Razorpay Dashboard (not KEY_SECRET)',
      );
    }

    let payload: {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            status?: string;
            notes?: Record<string, string>;
          };
        };
        payment_link?: {
          entity?: {
            id?: string;
            status?: string;
            notes?: Record<string, string>;
            order_id?: string;
          };
        };
      };
    };
    try {
      payload = JSON.parse(raw.toString('utf8')) as typeof payload;
    } catch {
      throw new BadRequestException('Invalid webhook JSON');
    }

    const event = payload.event;
    const payment = payload.payload?.payment?.entity;
    const paymentLink = payload.payload?.payment_link?.entity;
    const paymentId = payment?.id || paymentLink?.id;
    const eventKey =
      event && paymentId
        ? `${event}:${paymentId}`
        : event
          ? `${event}:unknown`
          : null;

    if (eventKey) {
      try {
        await this.prisma.processedWebhookEvent.create({
          data: { id: eventKey, source: 'razorpay' },
        });
      } catch {
        return { ok: true, duplicate: true };
      }
    }

    try {
      if (
        (event === 'payment.captured' || event === 'order.paid') &&
        payment?.order_id &&
        payment?.id
      ) {
        await this.orders.markPaidByRazorpayOrderId({
          razorpayOrderId: payment.order_id,
          razorpayPaymentId: payment.id,
        });
      } else if (
        (event === 'payment_link.paid' || event === 'payment_link.partially_paid') &&
        paymentLink?.notes?.orderId
      ) {
        await this.orders.markPaidByOrderId({
          orderId: paymentLink.notes.orderId,
          razorpayPaymentId: payment?.id,
          paymentMethod: 'razorpay_link',
        });
      } else if (
        event === 'payment.captured' &&
        payment?.notes?.orderId &&
        payment?.id
      ) {
        await this.orders.markPaidByOrderId({
          orderId: payment.notes.orderId,
          razorpayPaymentId: payment.id,
          paymentMethod: 'razorpay',
        });
      } else if (event === 'payment.failed' && payment?.order_id) {
        try {
          await this.orders.cancelPendingPayment({
            razorpayOrderId: payment.order_id,
            failed: true,
          });
        } catch (err) {
          this.logger.warn(
            `payment.failed handler skipped for ${payment.order_id}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        }
      }
    } catch (err) {
      if (eventKey) {
        await this.prisma.processedWebhookEvent
          .delete({ where: { id: eventKey } })
          .catch(() => undefined);
      }
      throw err;
    }

    return { ok: true };
  }
}
