import { Controller, Get, Query, UseGuards } from '@nestjs/common';

import { Public } from '../../common/auth/public.decorator';
import { OptionalCustomerAuthGuard } from '../../common/auth/optional-customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';

import { StorefrontBarService } from './storefront-bar.service';

@Controller('storefront')
export class StorefrontBarController {
  constructor(private readonly bar: StorefrontBarService) {}

  @Public()
  @UseGuards(OptionalCustomerAuthGuard)
  @Get('announcements')
  announcements(
    @Query('marketId') marketId?: string,
    @CurrentCustomer() customer?: CustomerUser,
  ) {
    return this.bar.listPublic({
      marketId: marketId?.trim() || undefined,
      customerEmail: customer?.email,
      customerUserId: customer?.userId,
    });
  }
}
