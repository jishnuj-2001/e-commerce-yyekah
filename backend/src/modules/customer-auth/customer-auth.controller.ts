import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { IsArray, IsBoolean, IsEmail, IsInt, IsOptional, IsString, Min, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import type { Request, Response } from 'express';
import { Public } from '../../common/auth/public.decorator';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import {
  clearCustomerAuthCookies,
  readCustomerRefreshToken,
  setCustomerAuthCookies,
} from '../../common/auth/session-cookies';
import { CurrentCustomer } from '../../common/auth/current-customer.decorator';
import type { CustomerUser } from '../../common/auth/current-customer.decorator';
import { CustomerAuthService } from './customer-auth.service';
import { CustomerSavedService } from './customer-saved.service';

class RequestOtpDto {
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address' })
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;
}

class VerifyOtpDto {
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address' })
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsString()
  @MinLength(4)
  code!: string;
}

class CognitoCompleteDto {
  @IsString()
  @MinLength(10)
  idToken!: string;

  @IsOptional()
  @IsString()
  refreshToken?: string;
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
  countryCode?: string;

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
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('auth/otp/quota')
  peekOtpQuota(@Body() body: RequestOtpDto) {
    return this.auth.peekOtpQuota(body);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('auth/otp/sent')
  recordOtpEmailSent(@Body() body: RequestOtpDto) {
    return this.auth.recordOtpEmailSent(body);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('auth/otp/request')
  requestOtp(@Body() body: RequestOtpDto) {
    return this.auth.requestOtp(body);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('auth/cognito/complete')
  async completeCognito(
    @Body() body: CognitoCompleteDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.completeCognitoLogin(body);
    setCustomerAuthCookies(res, this.config, {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
    return {
      ok: true,
      user: result.user,
      isNewUser: result.isNewUser,
    };
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('auth/otp/verify')
  async verifyOtp(
    @Body() body: VerifyOtpDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.verifyOtp(body);
    setCustomerAuthCookies(res, this.config, {
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
    return {
      ok: true,
      user: result.user,
      isNewUser: result.isNewUser,
    };
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('auth/token/refresh')
  async refreshToken(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refresh = readCustomerRefreshToken(req) || '';
    const pair = await this.auth.refreshSession(refresh);
    setCustomerAuthCookies(res, this.config, pair);
    return { ok: true };
  }

  @Public()
  @Post('auth/logout')
  logout(@Res({ passthrough: true }) res: Response) {
    clearCustomerAuthCookies(res, this.config);
    return { ok: true };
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
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('me/contact/otp/request')
  requestContactOtp(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: RequestOtpDto,
  ) {
    return this.auth.requestContactOtp(customer.userId, body);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('me/contact/otp/verify')
  verifyContactOtp(
    @CurrentCustomer() customer: CustomerUser,
    @Body() body: VerifyOtpDto,
  ) {
    return this.auth.verifyContactOtp(customer.userId, body);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/hints')
  engagementHints(@CurrentCustomer() customer: CustomerUser) {
    return this.auth.getEngagementHints(customer.userId);
  }

  @Public()
  @UseGuards(CustomerAuthGuard)
  @Get('me/orders')
  myOrders(@CurrentCustomer() customer: CustomerUser) {
    return this.auth.listOrders(customer.userId);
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
