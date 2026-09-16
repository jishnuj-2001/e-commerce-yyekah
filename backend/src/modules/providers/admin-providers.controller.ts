import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/auth/current-user.decorator';
import { EmailAdminService } from '../notifications/email-admin.service';
import { ProvidersService } from './providers.service';

class NestedNums {
  @IsOptional()
  @IsNumber()
  @Min(0)
  bounceWarnPct?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  bounceMinSent?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  latencyWarnMs?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  latencyHighMs?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  cpuWarn?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  cpuHigh?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  cpuCritical?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  p95WarnMs?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  fiveXxHigh?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  fiveXxCritical?: number;
  @IsOptional()
  @IsNumber()
  @Min(0)
  errorWarnPct?: number;
  @IsOptional()
  @IsNumber()
  @Min(0)
  errorCriticalPct?: number;
}

class UpdateInfraThresholdsDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  ratioWarnPct?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  ratioHighPct?: number;
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(200)
  ratioCriticalPct?: number;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NestedNums)
  brevo?: NestedNums;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NestedNums)
  neon?: NestedNums;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NestedNums)
  ecs?: NestedNums;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NestedNums)
  alb?: NestedNums;
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NestedNums)
  cloudfront?: NestedNums;
}

class ProviderModeDto {
  @IsOptional()
  @IsIn([
    'disabled',
    'test',
    'live',
    'simulator',
    'staging',
    'paused',
    'sandbox',
  ])
  mode?: string;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}

class UpdateProviderRuntimeDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => ProviderModeDto)
  payments?: ProviderModeDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ProviderModeDto)
  shipping?: ProviderModeDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ProviderModeDto)
  email?: ProviderModeDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ProviderModeDto)
  auth?: ProviderModeDto;

  @IsOptional()
  @IsString()
  reason?: string;
}

@Controller('admin/providers')
@UseGuards(JwtAuthGuard, RolesGuard)
@RequirePermission('email')
export class AdminProvidersController {
  constructor(
    private readonly providers: ProvidersService,
    private readonly emailAdmin: EmailAdminService,
  ) {}

  @Get('status')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  status(@Query('range') range?: string) {
    return this.providers.getStatus(range || '24h');
  }

  @Get('history')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  history(@Query('limit') limit?: string) {
    return this.providers.snapshotHistory(limit ? Number(limit) : 96);
  }

  @Get('thresholds')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  thresholds() {
    return this.providers.getThresholds();
  }

  @Patch('thresholds')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  updateThresholds(@Body() body: UpdateInfraThresholdsDto) {
    return this.providers.updateThresholds(
      body as Parameters<ProvidersService['updateThresholds']>[0],
    );
  }

  @Post('refresh')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  refresh(@Query('range') range?: string) {
    return this.providers.refreshAll(range || '24h');
  }

  @Post('outbound-pause')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  setOutboundPause(@Body() body: { paused: boolean }) {
    return this.providers.setOutboundPaused(Boolean(body.paused));
  }

  @Patch('runtime')
  @Roles(StaffRole.OWNER)
  updateRuntime(
    @Body() body: UpdateProviderRuntimeDto,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.providers.updateRuntime(
      body as Parameters<ProvidersService['updateRuntime']>[0],
      {
        id: user?.sub || 'unknown-owner',
        email: user?.email,
      },
    );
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
