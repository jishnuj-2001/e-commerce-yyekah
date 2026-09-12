import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Public } from '../../common/auth/public.decorator';
import { OptionalCustomerAuthGuard } from '../../common/auth/optional-customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import { PromotionsService } from './promotions.service';

class QuoteItemDto {
  @IsString()
  @MaxLength(64)
  productId!: string;

  @IsString()
  @MaxLength(32)
  size!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(99)
  quantity!: number;
}

class QuoteDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuoteItemDto)
  items?: QuoteItemDto[];
}

@Controller('promotions')
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Public()
  @UseGuards(OptionalCustomerAuthGuard)
  @Get('offers')
  offers(
    @Query('marketId') marketId?: string,
    @CurrentCustomer() customer?: CustomerUser,
  ) {
    return this.promotions.listPublicOffers({
      marketId: marketId?.trim() || undefined,
      customerEmail: customer?.email,
      customerUserId: customer?.userId,
    });
  }

  @Public()
  @UseGuards(OptionalCustomerAuthGuard)
  @Post('quote')
  quote(
    @Body() body: QuoteDto,
    @Query('market') market?: string,
    @CurrentCustomer() customer?: CustomerUser,
  ) {
    return this.promotions.quoteShopperCart({
      items: body.items,
      marketHandle: market?.trim() || undefined,
      customerEmail: customer?.email,
      customerUserId: customer?.userId,
    });
  }

  @Public()
  @Get('banners')
  banners() {
    return this.promotions.listLiveBanners();
  }

  @Public()
  @Get('sales')
  sales() {
    return this.promotions.listPublicSales();
  }
}
