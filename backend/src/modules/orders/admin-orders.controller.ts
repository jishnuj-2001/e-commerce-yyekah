import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { OrderStatus, StaffRole } from '@prisma/client';
import { IsEnum, IsOptional, IsString, IsBoolean, IsArray, ArrayMinSize, ArrayMaxSize, ValidateNested, IsEmail, IsInt, Min, Max, MinLength, MaxLength, Matches } from 'class-validator';
import { Type } from 'class-transformer';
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

class AdminCreateLineDto {
  @IsString()
  @MinLength(1)
  productId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  size!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  quantity!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  unitPaise?: number;
}

class AdminCreateShippingDto {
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

  @IsString()
  @MinLength(2)
  @MaxLength(20)
  pincode!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{2}$/i, { message: 'countryCode must be ISO alpha-2' })
  countryCode?: string;
}

class AdminCreateOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AdminCreateLineDto)
  items!: AdminCreateLineDto[];

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(20)
  phone!: string;

  @ValidateNested()
  @Type(() => AdminCreateShippingDto)
  shipping!: AdminCreateShippingDto;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  couponCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  markPaidImmediately?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentReference?: string;

  @IsOptional()
  @IsBoolean()
  createPaymentLink?: boolean;
}

class MarkPaidDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  paymentMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentReference?: string;
}

const ORDER_STATUS_SET = new Set<string>(Object.values(OrderStatus));

function parseStatusesQuery(raw?: string): OrderStatus[] {
  if (!raw?.trim()) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is OrderStatus => ORDER_STATUS_SET.has(s));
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
    @Query('statuses') statuses?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('sort') sort?: 'newest' | 'oldest' | 'total_desc' | 'total_asc',
    @Query('warehouseId') warehouseId?: string,
    @Query('unassigned') unassigned?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('paymentStatus') paymentStatus?: 'paid' | 'unpaid' | 'refunded',
    @Query('marketId') marketId?: string,
  ) {
    const statusList = parseStatusesQuery(statuses);
    return this.orders.adminList({
      status: statusList.length ? undefined : status,
      statuses: statusList.length ? statusList : undefined,
      q,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      sort,
      warehouseId: warehouseId || undefined,
      unassignedOnly: unassigned === '1' || unassigned === 'true',
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      paymentStatus: paymentStatus || undefined,
      marketId: marketId || undefined,
    });
  }

  @Get('export.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="orders-export.csv"')
  exportCsv(
    @Query('status') status?: OrderStatus,
    @Query('statuses') statuses?: string,
    @Query('q') q?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('paymentStatus') paymentStatus?: 'paid' | 'unpaid' | 'refunded',
    @Query('marketId') marketId?: string,
    @Query('warehouseId') warehouseId?: string,
  ) {
    const statusList = parseStatusesQuery(statuses);
    return this.orders.adminExportCsv({
      status: statusList.length ? undefined : status,
      statuses: statusList.length ? statusList : undefined,
      q,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      paymentStatus: paymentStatus || undefined,
      marketId: marketId || undefined,
      warehouseId: warehouseId || undefined,
    });
  }

  @Get('counts')
  counts(
    @Query('warehouseId') warehouseId?: string,
    @Query('marketId') marketId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.orders.counts({
      warehouseId: warehouseId || undefined,
      marketId: marketId || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    });
  }

  @Post()
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  create(
    @Body() body: AdminCreateOrderDto,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.orders.createStaffOrder({
      items: body.items,
      email: body.email,
      phone: body.phone,
      shipping: body.shipping,
      couponCode: body.couponCode,
      notes: body.notes,
      markPaidImmediately: body.markPaidImmediately,
      paymentMethod: body.paymentMethod,
      paymentReference: body.paymentReference,
      createPaymentLink: body.createPaymentLink,
      createdBy: user?.email || user?.sub || null,
    });
  }

  @Post(':id/mark-paid')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  markPaid(@Param('id') id: string, @Body() body: MarkPaidDto) {
    return this.orders.adminMarkPaid(id, {
      paymentMethod: body.paymentMethod,
      paymentReference: body.paymentReference,
    });
  }

  @Post(':id/payment-link')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('orders.write')
  paymentLink(@Param('id') id: string) {
    return this.orders.adminCreatePaymentLink(id);
  }

  @Get(':id/packing-slip')
  @Header('Content-Type', 'text/html; charset=utf-8')
  packingSlip(@Param('id') id: string) {
    return this.orders.packingSlipHtml(id);
  }

  @Get(':id/invoice-print')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  @RequirePermission('orders.read')
  @Header('Content-Type', 'text/html; charset=utf-8')
  invoicePrint(
    @Param('id') id: string,
    @Query('paper') paper?: string,
  ) {
    return this.orders.getInvoiceHtmlForAdmin(
      id,
      paper === 'thermal' ? 'thermal' : 'a4',
    );
  }

  @Get(':id/invoice')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS, StaffRole.VIEWER)
  @RequirePermission('orders.read')
  async downloadInvoice(
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { pdf, filename } = await this.orders.getInvoiceForAdmin(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${filename}"`,
    );
    res.setHeader('Content-Length', String(pdf.length));
    return res.send(pdf);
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

  @Post(':id/packs/:packId/short-pick')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
  @RequirePermission('pick_pack')
  shortPick(
    @Param('id') id: string,
    @Param('packId') packId: string,
    @Body()
    body: {
      orderItemId: string;
      quantity?: number;
      reason?: string;
      restockQty?: number;
    },
    @CurrentUser() user: AuthUser,
  ) {
    if (!body?.orderItemId) {
      throw new BadRequestException('orderItemId is required');
    }
    return this.fulfillment.shortPick({
      orderIdOrNumber: id,
      packId,
      orderItemId: body.orderItemId,
      quantity: body.quantity,
      reason: body.reason,
      restockQty: body.restockQty,
      staffUserId: user.sub,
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
