import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { Public } from '../../common/auth/public.decorator';
import { PromotionsService } from './promotions.service';

class QuoteDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  subtotalPaise!: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  productIds?: string[];

  @IsOptional()
  @IsString()
  marketId?: string;

  @IsOptional()
  @IsString()
  customerEmail?: string;

  @IsOptional()
  @IsString()
  customerUserId?: string;
}

@Controller('promotions')
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Public()
  @Get('offers')
  offers(
    @Query('marketId') marketId?: string,
    @Query('customerEmail') customerEmail?: string,
    @Query('customerUserId') customerUserId?: string,
  ) {
    return this.promotions.listPublicOffers({
      marketId: marketId?.trim() || undefined,
      customerEmail: customerEmail?.trim() || undefined,
      customerUserId: customerUserId?.trim() || undefined,
    });
  }

  @Public()
  @Post('quote')
  quote(@Body() body: QuoteDto) {
    return this.promotions.quotePublic(body.subtotalPaise, {
      productIds: body.productIds,
      marketId: body.marketId,
      customerEmail: body.customerEmail,
      customerUserId: body.customerUserId,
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
