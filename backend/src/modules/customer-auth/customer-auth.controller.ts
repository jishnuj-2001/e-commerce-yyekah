import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, Min, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { Public } from '../../common/auth/public.decorator';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import { CustomerAuthService } from './customer-auth.service';
import { CustomerSavedService } from './customer-saved.service';

class RequestOtpDto {
  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;
}

class VerifyOtpDto {
  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsString()
  @MinLength(4)
  code!: string;
}

class RefreshTokenDto {
  @IsString()
  @MinLength(10)
  refreshToken!: string;
}

class UpdateProfileDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsBoolean()
  announceEmailOptIn?: boolean;
}

class AddressDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  fullName!: string;

  @IsString()
  phone!: string;

  @IsString()
  addressLine1!: string;

  @IsOptional()
  @IsString()
  addressLine2?: string;

  @IsString()
  city!: string;

  @IsString()
  state!: string;

  @IsString()
  pincode!: string;

  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

class SyncWishlistDto {
  @IsArray()
  @IsString({ each: true })
  productIds!: string[];
}

class SyncCartItemDto {
  @IsString()
  productId!: string;

  @IsString()
  size!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

class SyncCartDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncCartItemDto)
  items!: SyncCartItemDto[];
}

@Controller()
export class CustomerAuthController {
  constructor(
    private readonly auth: CustomerAuthService,
    private readonly saved: CustomerSavedService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('auth/otp/request')
  requestOtp(@Body() body: RequestOtpDto) {
    return this.auth.requestOtp(body);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('auth/otp/verify')
  verifyOtp(@Body() body: VerifyOtpDto) {
    return this.auth.verifyOtp(body);
  }

  @Public()
  @Post('auth/token/refresh')
  refreshToken(@Body() body: RefreshTokenDto) {
    return this.auth.refreshSession(body.refreshToken);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me')
  me(@CurrentCustomer() customer: CustomerUser) {
    return this.auth.getProfile(customer.userId);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Patch('me')
  updateMe(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: UpdateProfileDto,
  ) {
    return this.auth.updateProfile(customer.userId, body);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post('me/contact/otp/request')
  requestContactOtp(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: RequestOtpDto,
  ) {
    return this.auth.requestContactOtp(customer.userId, body);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post('me/contact/otp/verify')
  verifyContactOtp(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: VerifyOtpDto,
  ) {
    return this.auth.verifyContactOtp(customer.userId, body);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/orders')
  myOrders(@CurrentCustomer() customer: CustomerUser) {
    return this.auth.listOrders(customer.userId);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/orders/:orderNumber')
  myOrder(
    @CurrentCustomer() customer: CustomerUser,
    @Param('orderNumber') orderNumber: string,
  ) {
    return this.auth.getOrder(customer.userId, orderNumber);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/addresses')
  addresses(@CurrentCustomer() customer: CustomerUser) {
    return this.auth.listAddresses(customer.userId);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Post('me/addresses')
  saveAddress(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: AddressDto,
  ) {
    return this.auth.upsertAddress(customer.userId, body);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Delete('me/addresses/:id')
  deleteAddress(
    @CurrentCustomer() customer: CustomerUser,
    @Param('id') id: string,
  ) {
    return this.auth.deleteAddress(customer.userId, id);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/wishlist')
  myWishlist(@CurrentCustomer() customer: CustomerUser) {
    return this.saved.getWishlist(customer.userId);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Put('me/wishlist')
  syncWishlist(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: SyncWishlistDto,
  ) {
    return this.saved.syncWishlist(customer.userId, body.productIds ?? []);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/cart')
  myCart(@CurrentCustomer() customer: CustomerUser) {
    return this.saved.getCart(customer.userId);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Put('me/cart')
  syncCart(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: SyncCartDto,
  ) {
    return this.saved.syncCart(customer.userId, body.items ?? []);
  }
}
