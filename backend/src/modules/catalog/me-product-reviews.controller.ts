import {
  Body,
  Controller,
  Get,
  Param,
  Post,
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
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Public } from '../../common/auth/public.decorator';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import { CatalogService } from './catalog.service';
import { CUSTOMER_IMAGE_MAX_COUNT } from '../../common/http/customer-upload';

class ReviewImageDto {
  @IsString()
  @MaxLength(2000)
  url!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  alt?: string;
}

class CreateProductReviewDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  orderNumber?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CUSTOMER_IMAGE_MAX_COUNT)
  @ValidateNested({ each: true })
  @Type(() => ReviewImageDto)
  images?: ReviewImageDto[];
}

@Controller('me/products')
export class MeProductReviewsController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('reviewed-ids')
  reviewedIds(@CurrentCustomer() customer: CustomerUser) {
    return this.catalog.listReviewedProductIds(customer.userId);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post(':productId/reviews')
  create(
    @CurrentCustomer() customer: CustomerUser,
    @Param('productId') productId: string,
    @Body() body: CreateProductReviewDto,
  ) {
    return this.catalog.createCustomerReview(customer.userId, productId, body);
  }
}
