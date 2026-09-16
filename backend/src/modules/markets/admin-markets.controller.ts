import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  CancelRefundMode,
  MarketPricingStrategy,
  MarketReverseMode,
  MarketStatus,
  OrderStatus,
  PriceRoundingRule,
  ShippingRateType,
  StaffRole,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { MarketsService } from './markets.service';

class MarketPricingDto {
  @IsOptional()
  @IsEnum(MarketPricingStrategy)
  strategy?: MarketPricingStrategy;

  @IsOptional()
  @IsNumber()
  fixedRate?: number | null;

  @IsOptional()
  @IsNumber()
  priceAdjustmentPercent?: number;

  @IsOptional()
  @IsEnum(PriceRoundingRule)
  roundingRule?: PriceRoundingRule;
}

class MarketTaxDto {
  @IsOptional()
  @IsBoolean()
  taxInclusive?: boolean;

  @IsOptional()
  @IsNumber()
  ratePercent?: number;

  @IsOptional()
  @IsBoolean()
  dutiesAtDelivery?: boolean;
}

class MarketDeliveryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  freeShippingMinMinor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  flatShippingMinor?: number;
}

class MarketCommercePolicyDto {
  @IsOptional()
  @IsEnum(OrderStatus)
  cancelUntilStatus?: OrderStatus;

  @IsOptional()
  @IsEnum(CancelRefundMode)
  cancelRefundMode?: CancelRefundMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  autoRefundMaxMinor?: number | null;

  @IsOptional()
  @IsBoolean()
  returnsEnabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  returnWindowDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  returnShipBackDays?: number;

  @IsOptional()
  @IsEnum(MarketReverseMode)
  reverseMode?: MarketReverseMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  reversePickupFeeMinor?: number;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  freeReturnReasons?: string[];

  @IsOptional()
  @IsBoolean()
  refundOriginalShippingOnFullReturn?: boolean;

  @IsOptional()
  @IsBoolean()
  refundDuties?: boolean;

  @IsOptional()
  @IsBoolean()
  rvpQcEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  exchangePreferred?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  restockingFeeMinor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  serialReturnerWindowDays?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  serialReturnerFeeBumpMinor?: number;
}

class CreateMarketDto {
  @IsString()
  name!: string;

  @IsString()
  handle!: string;

  @IsOptional()
  @IsEnum(MarketStatus)
  status?: MarketStatus;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @IsArray()
  @IsString({ each: true })
  countryCodes!: string[];

  @IsString()
  currencyCode!: string;

  @IsOptional()
  pricing?: MarketPricingDto;

  @IsOptional()
  tax?: MarketTaxDto;

  @IsOptional()
  delivery?: MarketDeliveryDto;

  @IsOptional()
  commercePolicy?: MarketCommercePolicyDto;
}

class UpdateMarketDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  handle?: string;

  @IsOptional()
  @IsEnum(MarketStatus)
  status?: MarketStatus;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  countryCodes?: string[];

  @IsOptional()
  @IsString()
  currencyCode?: string;

  @IsOptional()
  pricing?: MarketPricingDto;

  @IsOptional()
  tax?: MarketTaxDto;

  @IsOptional()
  delivery?: MarketDeliveryDto;

  @IsOptional()
  commercePolicy?: MarketCommercePolicyDto;
}

class ProductMarketPriceDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  amountMinor!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  compareAtMinor?: number | null;
}

class ShippingProfileDto {
  @IsString()
  name!: string;
}

class ShippingZoneDto {
  @IsString()
  name!: string;

  @IsArray()
  @IsString({ each: true })
  countryCodes!: string[];
}

class ShippingRateDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsEnum(ShippingRateType)
  type?: ShippingRateType;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  priceMinor!: number;
}

class UpdateShippingProfileDto {
  @IsOptional()
  @IsString()
  name?: string;
}

class UpdateShippingZoneDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  countryCodes?: string[];
}

class UpdateShippingRateDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEnum(ShippingRateType)
  type?: ShippingRateType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  priceMinor?: number;
}

@Controller('admin/markets')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN)
@RequirePermission('settings.store')
export class AdminMarketsController {
  constructor(private readonly markets: MarketsService) {}

  @Get()
  list() {
    return this.markets.adminList();
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.markets.adminGet(id);
  }

  @Post()
  create(@Body() body: CreateMarketDto) {
    return this.markets.adminCreate(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: UpdateMarketDto) {
    return this.markets.adminUpdate(id, body);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.markets.adminDelete(id);
  }

  @Post(':id/products/:productId/price')
  upsertProductPrice(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @Body() body: ProductMarketPriceDto,
  ) {
    return this.markets.upsertProductPrice(id, productId, body);
  }

  @Post(':id/shipping-profiles')
  createShippingProfile(
    @Param('id') id: string,
    @Body() body: ShippingProfileDto,
  ) {
    return this.markets.createShippingProfile(id, body);
  }

  @Post('shipping-profiles/:profileId/zones')
  createZone(
    @Param('profileId') profileId: string,
    @Body() body: ShippingZoneDto,
  ) {
    return this.markets.createShippingZone(profileId, body);
  }

  @Post('shipping-zones/:zoneId/rates')
  createRate(@Param('zoneId') zoneId: string, @Body() body: ShippingRateDto) {
    return this.markets.createShippingRate(zoneId, body);
  }

  @Patch('shipping-profiles/:profileId')
  updateProfile(
    @Param('profileId') profileId: string,
    @Body() body: UpdateShippingProfileDto,
  ) {
    return this.markets.updateShippingProfile(profileId, body);
  }

  @Delete('shipping-profiles/:profileId')
  deleteProfile(@Param('profileId') profileId: string) {
    return this.markets.deleteShippingProfile(profileId);
  }

  @Patch('shipping-zones/:zoneId')
  updateZone(
    @Param('zoneId') zoneId: string,
    @Body() body: UpdateShippingZoneDto,
  ) {
    return this.markets.updateShippingZone(zoneId, body);
  }

  @Delete('shipping-zones/:zoneId')
  deleteZone(@Param('zoneId') zoneId: string) {
    return this.markets.deleteShippingZone(zoneId);
  }

  @Patch('shipping-rates/:rateId')
  updateRate(
    @Param('rateId') rateId: string,
    @Body() body: UpdateShippingRateDto,
  ) {
    return this.markets.updateShippingRate(rateId, body);
  }

  @Delete('shipping-rates/:rateId')
  deleteRate(@Param('rateId') rateId: string) {
    return this.markets.deleteShippingRate(rateId);
  }
}
