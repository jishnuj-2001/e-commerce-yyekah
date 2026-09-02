import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

/** Indian GSTIN: 15 chars — 2 digit state + PAN + entity + Z + checksum */
const GSTIN_REGEX =
  /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i;

/** Indian PAN: 10 chars */
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/i;

export class UpdateSettingsDto {
  @IsOptional()
  @ValidateIf((_o, v) => v != null && String(v).trim() !== '')
  @IsEmail()
  @MaxLength(320)
  supportEmail?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  supportPhone?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v != null && String(v).trim() !== '')
  @IsString()
  @MaxLength(15)
  @Matches(GSTIN_REGEX, {
    message: 'GSTIN must be a valid 15-character Indian GSTIN',
  })
  gstin?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  freeShippingMinPaise?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  flatShippingPaise?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  announcement?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  defaultCourier?: string;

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
  @IsString()
  @MaxLength(256)
  legalEntityName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  registeredAddress?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v != null && String(v).trim() !== '')
  @IsString()
  @MaxLength(10)
  @Matches(PAN_REGEX, { message: 'PAN must be a valid 10-character Indian PAN' })
  pan?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  grievanceOfficerName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  grievanceOfficerDesignation?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v != null && String(v).trim() !== '')
  @IsEmail()
  @MaxLength(320)
  grievanceOfficerEmail?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  grievanceOfficerPhone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  paymentMethods?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  storeName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  brandAccent?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  brandBackground?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  aboutBody?: string | null;

  @IsOptional()
  navJson?: unknown;

  @IsOptional()
  @IsBoolean()
  maintenanceMode?: boolean;

  @IsOptional()
  @IsBoolean()
  checkoutPaused?: boolean;

  @IsOptional()
  @IsBoolean()
  awbPaused?: boolean;

  @IsOptional()
  @IsBoolean()
  showInterestEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  reviewsEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  cookieBannerEnabled?: boolean;
}
