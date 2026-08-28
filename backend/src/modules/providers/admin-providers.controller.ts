import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { EmailAdminService } from '../notifications/email-admin.service';
import { ProvidersService } from './providers.service';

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
    return this.providers.getStatus(range || '7d');
  }

  @Post('refresh')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  refresh(@Query('range') range?: string) {
    return this.providers.refreshAll(range || '7d');
  }

  @Post('outbound-pause')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  setOutboundPause(@Body() body: { paused: boolean }) {
    return this.providers.setOutboundPaused(Boolean(body.paused));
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
