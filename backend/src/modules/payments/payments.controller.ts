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
    try {
      const order = await this.orders.markPaidByRazorpayOrderId({
        razorpayOrderId: body.razorpayOrderId,
        razorpayPaymentId: body.razorpayPaymentId,
      });
      return { ok: true, orderNumber: order.orderNumber, status: order.status };
    } catch (e) {
      if (e instanceof HttpException) throw e;
      throw new BadRequestException('Could not mark order as paid');
    }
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
