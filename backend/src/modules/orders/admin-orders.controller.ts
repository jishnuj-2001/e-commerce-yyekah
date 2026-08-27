import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { OrderStatus, StaffRole } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/auth/current-user.decorator';
import { OrdersService } from './orders.service';
import { FulfillmentService } from './fulfillment.service';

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

  @IsString()
  reason!: string;
}

@Controller('admin/orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
@RequirePermission('orders.read')
export class AdminOrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly fulfillment: FulfillmentService,
  ) {}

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
    @CurrentUser() user?: AuthUser,
  ) {
    return this.orders.assignWarehouse(
      id,
      body.warehouseId,
      body.reason,
      user?.email || user?.sub || null,
    );
  }

  @Get(':id/packs/:packId/fulfillment')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  @RequirePermission('orders.read')
  getFulfillmentSession(
    @Param('id') id: string,
    @Param('packId') packId: string,
  ) {
    return this.fulfillment.getSession(id, packId);
  }

  @Post(':id/packs/:packId/fulfillment/start-pick')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  startPick(@Param('id') id: string, @Param('packId') packId: string) {
    return this.fulfillment.startPick(id, packId);
  }

  @Post(':id/packs/:packId/fulfillment/pick-line/:itemId')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  pickLine(
    @Param('id') id: string,
    @Param('packId') packId: string,
    @Param('itemId') itemId: string,
    @Body() body?: { qty?: number },
  ) {
    return this.fulfillment.pickLine(
      id,
      packId,
      itemId,
      typeof body?.qty === 'number' ? body.qty : undefined,
    );
  }

  @Post(':id/packs/:packId/fulfillment/complete-pick')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  completePick(@Param('id') id: string, @Param('packId') packId: string) {
    return this.fulfillment.completePick(id, packId);
  }

  @Post(':id/packs/:packId/fulfillment/start-pack')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  startPack(@Param('id') id: string, @Param('packId') packId: string) {
    return this.fulfillment.startPack(id, packId);
  }

  @Post(':id/packs/:packId/fulfillment/pack-line/:itemId')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  packLine(
    @Param('id') id: string,
    @Param('packId') packId: string,
    @Param('itemId') itemId: string,
    @Body() body?: { qty?: number },
  ) {
    return this.fulfillment.packLine(
      id,
      packId,
      itemId,
      typeof body?.qty === 'number' ? body.qty : undefined,
    );
  }

  @Post(':id/packs/:packId/fulfillment/complete-pack')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  completePack(
    @Param('id') id: string,
    @Param('packId') packId: string,
    @Body() body?: { allowIncomplete?: boolean },
  ) {
    return this.fulfillment.completePack(id, packId, {
      allowIncomplete: Boolean(body?.allowIncomplete),
    });
  }

  @Post(':id/packs/:packId/fail-intent')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('pick_pack')
  stageFailIntent(
    @Param('id') id: string,
    @Param('packId') packId: string,
    @Body()
    body: {
      reason?: string;
      restock?: { orderItemId: string; quantity: number }[];
    },
  ) {
    return this.fulfillment.stageFailIntent({
      orderIdOrNumber: id,
      packId,
      reason: body?.reason,
      restock: body?.restock,
    });
  }

  @Delete(':id/packs/:packId/fail-intent')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('pick_pack')
  clearFailIntent(
    @Param('id') id: string,
    @Param('packId') packId: string,
  ) {
    return this.fulfillment.clearFailIntent({
      orderIdOrNumber: id,
      packId,
    });
  }

  @Post(':id/packs/:packId/fail')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('pick_pack')
  failPack(
    @Param('id') id: string,
    @Param('packId') packId: string,
    @Body()
    body: {
      reason?: string;
      restock?: { orderItemId: string; quantity: number }[];
    },
    @CurrentUser() user: AuthUser,
  ) {
    return this.fulfillment.failPack({
      orderIdOrNumber: id,
      packId,
      reason: body?.reason,
      restock: body?.restock,
      staffUserId: user.sub,
    });
  }
}
