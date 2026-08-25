import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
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
  async list(@Query('unread') unread?: string) {
    const [items, unreadCount] = await Promise.all([
      this.alerts.list({ unreadOnly: unread === '1' }),
      this.alerts.unreadCount(),
    ]);
    return { items, unreadCount };
  }

  @Post(':id/read')
  markRead(@Param('id') id: string) {
    return this.alerts.markRead(id);
  }

  @Post('read-all')
  markAll() {
    return this.alerts.markAllRead();
  }
}
