import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { FulfillmentService } from './fulfillment.service';

@Controller('admin/fulfillment')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
@RequirePermission('orders.read')
export class AdminFulfillmentController {
  constructor(private readonly fulfillment: FulfillmentService) {}

  @Get('desk')
  desk(
    @Query('stage')
    stage?: 'to_pick' | 'packing' | 'waybill' | 'ready' | 'out' | 'failed',
    @Query('warehouseId') warehouseId?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.fulfillment.listDesk({
      stage: stage || 'to_pick',
      warehouseId: warehouseId || undefined,
      q: q || undefined,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get('desk/counts')
  deskCounts(
    @Query('warehouseId') warehouseId?: string,
    @Query('q') q?: string,
  ) {
    return this.fulfillment.deskCounts({
      warehouseId: warehouseId || undefined,
      q: q || undefined,
    });
  }
}
