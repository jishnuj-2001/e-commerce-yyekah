import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CheckoutLineDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  productId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  size!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(99)
  quantity!: number;
}

export class ShippingDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  line1!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  line2?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  city!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  state!: string;

  /** Postal code — validated server-side by country (India: 6-digit PIN). */
  @IsString()
  @MinLength(3)
  @MaxLength(16)
  pincode!: string;

  /** ISO 3166-1 alpha-2 — must match active market country list. */
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{2}$/i, { message: 'countryCode must be ISO alpha-2' })
  countryCode?: string;
}

export class CreateCheckoutSessionDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CheckoutLineDto)
  items!: CheckoutLineDto[];

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  couponCode?: string;

  /** Active market handle from storefront cookie (yyekah_market). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  market?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  currencyCode?: string;

  @ValidateNested()
  @Type(() => ShippingDto)
  shipping!: ShippingDto;
}

export class PreviewFulfillmentPlanDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CheckoutLineDto)
  items!: CheckoutLineDto[];

  @IsString()
  @MinLength(3)
  @MaxLength(16)
  pincode!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{2}$/i, { message: 'countryCode must be ISO alpha-2' })
  countryCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  market?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  couponCode?: string;
}
