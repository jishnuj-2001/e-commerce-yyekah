import {
  BadRequestException,
  Body,
  Controller,
  HttpException,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { Public } from '../../common/auth/public.decorator';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import { OrdersService } from '../orders/orders.service';
import { PaymentsService } from './payments.service';

class ConfirmPaymentDto {
  @IsString()
  @MinLength(1)
  razorpayOrderId!: string;

  @IsString()
  @MinLength(1)
  razorpayPaymentId!: string;

  @IsString()
  @MinLength(1)
  razorpaySignature!: string;

  @IsOptional()
  @IsString()
  orderNumber?: string;
}

class SettlePaymentDto {
  @IsOptional()
  @IsString()
  orderNumber?: string;

  @IsOptional()
  @IsString()
  razorpayOrderId?: string;
}

class CancelPaymentDto {
  @IsOptional()
  @IsString()
  razorpayOrderId?: string;

  @IsOptional()
  @IsString()
  orderNumber?: string;
}

/** Client-side confirm after Checkout success (backup to webhook). */
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly orders: OrdersService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('confirm')
  async confirm(@Body() body: ConfirmPaymentDto) {
    const ok = this.payments.verifyPaymentSignature({
      orderId: body.razorpayOrderId,
      paymentId: body.razorpayPaymentId,
      signature: body.razorpaySignature,
    });
    if (!ok) {
      throw new BadRequestException(
        'Payment signature could not be verified. If checkout was interrupted, retry payment from your bag.',
      );
    }
    const expectedOrderNumber = body.orderNumber?.trim();
    try {
      const order = await this.orders.markPaidByRazorpayOrderId({
        razorpayOrderId: body.razorpayOrderId,
        razorpayPaymentId: body.razorpayPaymentId,
        expectedOrderNumber,
      });
      return { ok: true, orderNumber: order.orderNumber, status: order.status };
    } catch (e) {
      if (e instanceof HttpException) throw e;
      throw new BadRequestException('Could not mark order as paid');
    }
  }

  /**
   * Reconcile PENDING_PAYMENT against Razorpay capture status.
   * Used when webhook can’t reach localhost and client confirm was missed.
   */
  @Public()
  @UseGuards(CustomerAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('settle')
  async settle(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: SettlePaymentDto,
  ) {
    const orderNumber = body.orderNumber?.trim();
    const razorpayOrderId = body.razorpayOrderId?.trim();
    if (!orderNumber && !razorpayOrderId) {
      throw new BadRequestException('orderNumber or razorpayOrderId required');
    }

    const order = await this.orders.findPendingForSettle({
      orderNumber,
      razorpayOrderId,
      userId: customer.userId,
      email: customer.email,
    });

    if (
      order.status === 'PAID' ||
      order.status === 'CONFIRMED' ||
      order.status === 'PACKED' ||
      order.status === 'SHIPPED' ||
      order.status === 'PARTIALLY_SHIPPED' ||
      order.status === 'DELIVERED'
    ) {
      return {
        ok: true,
        alreadyPaid: true,
        orderNumber: order.orderNumber,
        status: order.status,
      };
    }

    if (!order.razorpayOrderId) {
      throw new BadRequestException('Order has no Razorpay order id');
    }

    const settleable =
      order.status === 'PENDING_PAYMENT' ||
      order.status === 'CANCELLED' ||
      order.status === 'FAILED_PAYMENT';
    if (!settleable) {
      throw new BadRequestException(
        `Cannot settle payment from status ${order.status}`,
      );
    }

    const paymentId = await this.payments.findCapturedPaymentId(
      order.razorpayOrderId,
    );
    if (!paymentId) {
      return {
        ok: false,
        pending: true,
        orderNumber: order.orderNumber,
        status: order.status,
        message: 'No captured Razorpay payment yet',
      };
    }

    const paid = await this.orders.markPaidByRazorpayOrderId({
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: paymentId,
    });
    return {
      ok: true,
      orderNumber: paid.orderNumber,
      status: paid.status,
      razorpayPaymentId: paymentId,
    };
  }

  /** Shopper dismissed Checkout — release reserved stock. Requires customer session. */
  @Public()
  @UseGuards(CustomerAuthGuard)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('cancel')
  async cancel(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: CancelPaymentDto,
  ) {
    return this.orders.cancelPendingPayment({
      razorpayOrderId: body.razorpayOrderId,
      orderNumber: body.orderNumber,
      userId: customer.userId,
      email: customer.email,
    });
  }
}
