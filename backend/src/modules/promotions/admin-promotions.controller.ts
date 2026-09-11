import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CouponAppliesTo, CouponType, StaffRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { PromotionsService } from './promotions.service';

class CreateCouponDto {
  @IsString()
  code!: string;

  @IsOptional()
  @IsString()
  label?: string;

  @IsEnum(CouponType)
  type!: CouponType;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  value!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minSubtotalPaise?: number;

  @IsOptional()
  @ValidateIf((_, v) => v != null)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimit?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v != null && v !== '')
  @IsString()
  startsAt?: string;

  @IsOptional()
  @ValidateIf((_, v) => v != null && v !== '')
  @IsString()
  endsAt?: string;

  @IsOptional()
  @IsBoolean()
  autoApply?: boolean;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsEnum(CouponAppliesTo)
  appliesTo?: CouponAppliesTo;

  @IsOptional()
  @IsString({ each: true })
  targetIds?: string[];

  @IsOptional()
  @ValidateIf((_, v) => v != null && v !== '')
  @IsString()
  marketId?: string | null;
}

class UpdateCouponDto {
  @IsOptional()
  @IsString()
  label?: string | null;

  @IsOptional()
  @IsEnum(CouponType)
  type?: CouponType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  value?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minSubtotalPaise?: number;

  @IsOptional()
  @ValidateIf((_, v) => v != null)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimit?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v != null && v !== '')
  @IsString()
  startsAt?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v != null && v !== '')
  @IsString()
  endsAt?: string | null;

  @IsOptional()
  @IsBoolean()
  autoApply?: boolean;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsEnum(CouponAppliesTo)
  appliesTo?: CouponAppliesTo;

  @IsOptional()
  @IsString({ each: true })
  targetIds?: string[];

  @IsOptional()
  @ValidateIf((_, v) => v != null && v !== '')
  @IsString()
  marketId?: string | null;
}

class CreateBannerDto {
  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  subtitle?: string;

  @IsString()
  imageUrl!: string;

  @IsOptional()
  @IsString()
  ctaLabel?: string;

  @IsOptional()
  @IsString()
  ctaHref?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsString()
  startsAt?: string;

  @IsOptional()
  @IsString()
  endsAt?: string;

  @IsOptional()
  @ValidateIf((_, v) => v != null)
  @IsIn(['SALE', 'COUPON'])
  linkKind?: 'SALE' | 'COUPON' | null;

  @IsOptional()
  @ValidateIf((_, v) => v != null)
  @IsString()
  linkId?: string | null;
}

class UpdateBannerDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  subtitle?: string | null;

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsOptional()
  @IsString()
  ctaLabel?: string | null;

  @IsOptional()
  @IsString()
  ctaHref?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsString()
  startsAt?: string | null;

  @IsOptional()
  @IsString()
  endsAt?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v != null)
  @IsIn(['SALE', 'COUPON'])
  linkKind?: 'SALE' | 'COUPON' | null;

  @IsOptional()
  @ValidateIf((_, v) => v != null)
  @IsString()
  linkId?: string | null;
}

class CreateSaleDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  label?: string;

  @IsIn(['ALL', 'COLLECTION', 'CATEGORY', 'OCCASION'])
  scope!: 'ALL' | 'COLLECTION' | 'CATEGORY' | 'OCCASION';

  @IsOptional()
  @IsString()
  target?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  percentOff!: number;

  @IsOptional()
  @IsString()
  startsAt?: string;

  @IsOptional()
  @IsString()
  endsAt?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

class UpdateSaleDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  label?: string | null;

  @IsOptional()
  @IsIn(['ALL', 'COLLECTION', 'CATEGORY', 'OCCASION'])
  scope?: 'ALL' | 'COLLECTION' | 'CATEGORY' | 'OCCASION';

  @IsOptional()
  @IsString()
  target?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  percentOff?: number;

  @IsOptional()
  @IsString()
  startsAt?: string | null;

  @IsOptional()
  @IsString()
  endsAt?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

@Controller('admin/promotions')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN)
@RequirePermission('promotions')
export class AdminPromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get('coupons')
  list() {
    return this.promotions.list();
  }

  @Post('coupons')
  create(@Body() body: CreateCouponDto) {
    return this.promotions.create(body);
  }

  @Patch('coupons/:id')
  update(@Param('id') id: string, @Body() body: UpdateCouponDto) {
    return this.promotions.update(id, body);
  }

  @Get('banners')
  listBanners(@Query('all') all?: string) {
    return this.promotions.listBanners(all === '1');
  }

  @Post('banners')
  createBanner(@Body() body: CreateBannerDto) {
    return this.promotions.createBanner(body);
  }

  @Patch('banners/:id')
  updateBanner(@Param('id') id: string, @Body() body: UpdateBannerDto) {
    return this.promotions.updateBanner(id, body);
  }

  @Delete('banners/:id')
  deleteBanner(@Param('id') id: string) {
    return this.promotions.deleteBanner(id);
  }

  @Get('sales')
  listSales() {
    return this.promotions.listSales();
  }

  @Post('sales')
  createSale(@Body() body: CreateSaleDto) {
    return this.promotions.createSale(body);
  }

  @Patch('sales/:id')
  updateSale(@Param('id') id: string, @Body() body: UpdateSaleDto) {
    return this.promotions.updateSale(id, body);
  }

  @Delete('sales/:id')
  deleteSale(@Param('id') id: string) {
    return this.promotions.deleteSale(id);
  }
}
