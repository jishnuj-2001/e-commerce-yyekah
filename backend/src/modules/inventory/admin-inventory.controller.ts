import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { InwardSource, InwardStatus, StaffRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthUser } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { InventoryService } from './inventory.service';
import { InwardService } from './inward.service';

class AdjustDto {
  @IsString()
  variantId!: string;

  @Type(() => Number)
  @IsInt()
  delta!: number;

  @IsString()
  reason!: string;

  @Type(() => Number)
  @IsInt()
  expectedOnHand!: number;

  @Type(() => Number)
  @IsInt()
  expectedReserved!: number;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  warehouseId?: string;
}

class TransferLineDto {
  @IsString()
  variantId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;
}

class TransferStockDto {
  @IsString()
  fromWarehouseId!: string;

  @IsString()
  toWarehouseId!: string;

  @IsIn(['all', 'selected'])
  mode!: 'all' | 'selected';

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TransferLineDto)
  lines?: TransferLineDto[];

  @IsOptional()
  @IsBoolean()
  activateTo?: boolean;
}

class InwardLineDto {
  @IsString()
  variantId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;

  @IsOptional()
  @IsString()
  orderItemId?: string;
}

class CreateInwardDto {
  @IsString()
  warehouseId!: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InwardLineDto)
  lines!: InwardLineDto[];
}

class InwardQaLineDto {
  @IsString()
  lineId!: string;

  @IsIn(['PASS', 'FAIL'])
  result!: 'PASS' | 'FAIL';

  @IsOptional()
  @IsString()
  failReason?: string;
}

class InwardQaDto {
  @IsIn(['PASS', 'FAIL'])
  result!: 'PASS' | 'FAIL';

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => InwardQaLineDto)
  lineResults?: InwardQaLineDto[];
}

@Controller('admin/inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
@RequirePermission('inventory')
export class AdminInventoryController {
  constructor(
    private readonly inventory: InventoryService,
    private readonly inward: InwardService,
  ) {}

  @Get()
  @Roles(
    StaffRole.OWNER,
    StaffRole.ADMIN,
    StaffRole.OPS,
    StaffRole.VIEWER,
  )
  list(
    @Query('lowStock') lowStock?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('sort') sort?: 'name' | 'available_asc' | 'available_desc' | 'sku',
    @Query('warehouseId') warehouseId?: string,
  ) {
    return this.inventory.list({
      lowStockOnly: lowStock === '1' || lowStock === 'true',
      q,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
      sort,
      warehouseId: warehouseId || undefined,
    });
  }

  @Post('adjust')
  adjust(@Body() body: AdjustDto, @CurrentUser() user: AuthUser) {
    return this.inventory.adjust({
      ...body,
      warehouseId: body.warehouseId,
      createdBy: user.email || user.sub,
    });
  }

  @Post('transfer')
  transfer(@Body() body: TransferStockDto, @CurrentUser() user: AuthUser) {
    return this.inventory.transfer({
      fromWarehouseId: body.fromWarehouseId,
      toWarehouseId: body.toWarehouseId,
      mode: body.mode,
      lines: body.lines,
      activateTo: body.activateTo,
      createdBy: user.email || user.sub,
    });
  }

  @Get('adjustments')
  @Roles(
    StaffRole.OWNER,
    StaffRole.ADMIN,
    StaffRole.OPS,
    StaffRole.VIEWER,
  )
  adjustments(
    @Query('variantId') variantId?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.inventory.listAdjustments({
      variantId,
      warehouseId: warehouseId || undefined,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get('inwards')
  @Roles(
    StaffRole.OWNER,
    StaffRole.ADMIN,
    StaffRole.OPS,
    StaffRole.VIEWER,
  )
  listInwards(
    @Query('status') status?: InwardStatus,
    @Query('source') source?: InwardSource,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.inward.list({
      status,
      source,
      q,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get('inwards/:id')
  @Roles(
    StaffRole.OWNER,
    StaffRole.ADMIN,
    StaffRole.OPS,
    StaffRole.VIEWER,
  )
  getInward(@Param('id') id: string) {
    return this.inward.get(id);
  }

  @Post('inwards')
  createInward(@Body() body: CreateInwardDto, @CurrentUser() user: AuthUser) {
    return this.inward.createPurchase({
      warehouseId: body.warehouseId,
      note: body.note,
      lines: body.lines,
      createdBy: user.email || user.sub,
    });
  }

  @Post('inwards/:id/confirm-receive')
  confirmReceive(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.inward.confirmReceive(id, user.email || user.sub);
  }

  @Post('inwards/:id/qa')
  qaInward(
    @Param('id') id: string,
    @Body() body: InwardQaDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.inward.qa({
      id,
      result: body.result,
      note: body.note,
      lineResults: body.lineResults,
      staffLabel: user.email || user.sub,
    });
  }

  @Post('inwards/:id/post')
  postInward(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.inward.post(id, user.email || user.sub);
  }
}
