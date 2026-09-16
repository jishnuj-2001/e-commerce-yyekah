import { Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { AlertsService } from './alerts.service';

@Controller('admin/alerts')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
@RequirePermission('dashboard')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  list(
    @Query('cursor') cursor?: string,
    @Query('take') take?: string,
    @Query('unread') unread?: string,
    @Query('category') category?: string,
  ) {
    const parsed = Number.parseInt(take ?? '', 10);
    return this.alerts.listPage({
      cursor,
      take: Number.isFinite(parsed) ? parsed : undefined,
      unreadOnly: unread === '1',
      category,
    });
  }

  @Post('read-all')
  markAll() {
    return this.alerts.markAllRead();
  }

  @Post(':id/read')
  markRead(@Param('id') id: string) {
    return this.alerts.markRead(id);
  }
}
