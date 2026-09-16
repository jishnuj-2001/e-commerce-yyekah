import { Body, Controller, Get, Patch, Query, UseGuards } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import {
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { EmailAdminService } from './email-admin.service';

class UpdateMessageSettingsDto {
  @IsOptional()
  @IsObject()
  categoryEnabled?: Record<string, boolean>;

  @IsOptional()
  @IsObject()
  eventEnabled?: Record<string, boolean>;

  @IsOptional()
  @IsBoolean()
  outboundPaused?: boolean;

  @IsOptional()
  @IsString()
  fromName?: string | null;

  @IsOptional()
  @IsString()
  fromAddress?: string | null;

  @IsOptional()
  @IsObject()
  fromAddresses?: Record<string, string>;

  @IsOptional()
  @IsString()
  logoUrl?: string | null;

  @IsOptional()
  @IsBoolean()
  requireTrackingForShipped?: boolean;

  @IsOptional()
  @IsBoolean()
  supportReplyEmailDefault?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  dailySoftCap?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  otpMaxPerHour?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  otpMaxPerDay?: number | null;
}

/** Messages admin API — alias of email settings/logs with SMS channel support. */
@Controller('admin/messages')
@UseGuards(JwtAuthGuard, RolesGuard)
@RequirePermission('email')
export class AdminMessagesController {
  constructor(private readonly emailAdmin: EmailAdminService) {}

  @Get('settings')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  getSettings() {
    return this.emailAdmin.getSettings();
  }

  @Patch('settings')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  updateSettings(@Body() body: UpdateMessageSettingsDto) {
    return this.emailAdmin.updateSettings(body);
  }

  @Get('analytics')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  analytics(
    @Query('range') range?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.emailAdmin.analytics({ range, from, to });
  }

  @Get('logs')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  logs(
    @Query('limit') limit?: string,
    @Query('category') category?: string,
    @Query('event') event?: string,
    @Query('outcome') outcome?: string,
    @Query('channel') channel?: string,
  ) {
    return this.emailAdmin.logs({
      limit: limit ? Number(limit) : undefined,
      category,
      event,
      outcome,
      channel,
    });
  }
}
