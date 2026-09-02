import { Controller, Get, Query } from '@nestjs/common';

import { Public } from '../../common/auth/public.decorator';

import { StorefrontBarService } from './storefront-bar.service';



@Controller('storefront')

export class StorefrontBarController {

  constructor(private readonly bar: StorefrontBarService) {}



  @Public()

  @Get('announcements')

  announcements(

    @Query('marketId') marketId?: string,

    @Query('customerEmail') customerEmail?: string,

    @Query('customerUserId') customerUserId?: string,

  ) {

    return this.bar.listPublic({

      marketId: marketId?.trim() || undefined,

      customerEmail: customerEmail?.trim() || undefined,

      customerUserId: customerUserId?.trim() || undefined,

    });

  }

}


