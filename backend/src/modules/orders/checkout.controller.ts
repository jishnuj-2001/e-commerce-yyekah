import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/auth/public.decorator';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import {
  CreateCheckoutSessionDto,
  PreviewFulfillmentPlanDto,
} from './dto/checkout.dto';
import { OrdersService } from './orders.service';

@Controller('checkout')
export class CheckoutController {
  constructor(private readonly orders: OrdersService) {}

  /** Preview multi-pack delivery plan for bag / checkout (no reserve). */
  @Public()
  @UseGuards(CustomerAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('fulfillment-plan')
  previewPlan(
    @CurrentCustomer() _customer: CustomerUser,
    @Body() body: PreviewFulfillmentPlanDto,
  ) {
    return this.orders.previewFulfillmentPlan({
      items: body.items,
      pincode: body.pincode,
      countryCode: body.countryCode,
      market: body.market,
      email: _customer.email,
      userId: _customer.userId,
    });
  }

  /** Storefront checkout — requires customer OTP session (Bearer customer JWT). */
  @Public()
  @UseGuards(CustomerAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('session')
  createSession(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: CreateCheckoutSessionDto,
  ) {
    return this.orders.createCheckoutSession({
      ...body,
      userId: customer.userId,
      email: body.email || customer.email || '',
      phone: body.phone || customer.phone,
      accountEmail: customer.email,
      couponCode: undefined,
    });
  }
}
