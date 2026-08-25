import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import { OrderStatus, StaffRole } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { OrdersService } from './orders.service';

class UpdateOrderDto {
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @IsOptional()
  @IsString()
  trackingNumber?: string;

  @IsOptional()
  @IsString()
  courier?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

class AssignWarehouseDto {
  @IsString()
  warehouseId!: string;
}

@Controller('admin/orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
@RequirePermission('orders.read')
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(
    @Query('status') status?: OrderStatus,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('sort') sort?: 'newest' | 'oldest' | 'total_desc' | 'total_asc',
    @Query('warehouseId') warehouseId?: string,
    @Query('unassigned') unassigned?: string,
  ) {
    return this.orders.adminList({
      status,
      q,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      sort,
      warehouseId: warehouseId || undefined,
      unassignedOnly: unassigned === '1' || unassigned === 'true',
    });
  }

  @Get('counts')
  counts() {
    return this.orders.counts();
  }

  @Get(':id/packing-slip')
  @Header('Content-Type', 'text/html; charset=utf-8')
  packingSlip(@Param('id') id: string) {
    return this.orders.packingSlipHtml(id);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.orders.adminGet(id);
  }

  @Patch(':id')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  update(@Param('id') id: string, @Body() body: UpdateOrderDto) {
    return this.orders.adminUpdate(id, body);
  }

  @Patch(':id/warehouse')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  assignWarehouse(
    @Param('id') id: string,
    @Body() body: AssignWarehouseDto,
  ) {
    return this.orders.assignWarehouse(id, body.warehouseId);
  }
}
