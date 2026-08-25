import { Body, Controller, Get, Post } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { Public } from '../../common/auth/public.decorator';
import { PromotionsService } from './promotions.service';

class QuoteDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  subtotalPaise!: number;

  @IsOptional()
  @IsString()
  code?: string;
}

@Controller('promotions')
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Public()
  @Get('offers')
  offers() {
    return this.promotions.listPublicOffers();
  }

  @Public()
  @Post('quote')
  quote(@Body() body: QuoteDto) {
    return this.promotions.quotePublic(body.subtotalPaise, body.code);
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
