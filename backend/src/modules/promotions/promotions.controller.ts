import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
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

class QuoteLineDto {
  @IsString()
  @MaxLength(64)
  productId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000_000_000)
  paise!: number;
}

class QuoteDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000_000_000)
  subtotalPaise!: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  productIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuoteLineDto)
  lines?: QuoteLineDto[];

  @IsOptional()
  @IsString()
  marketId?: string;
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
    @CurrentCustomer() customer?: CustomerUser,
  ) {
    return this.promotions.quotePublic(body.subtotalPaise, {
      productIds: body.productIds,
      linePaise: body.lines,
      marketId: body.marketId,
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
