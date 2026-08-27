import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { IsInt, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthUser } from '../../common/auth/current-user.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { InventoryService } from './inventory.service';

class AdjustDto {
  @IsString()
  variantId!: string;

  @Type(() => Number)
  @IsInt()
  delta!: number;

  @IsString()
  reason!: string;

  /** Baseline from the UI when the draft was built — rejects stale screens. */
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

@Controller('admin/inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
@RequirePermission('inventory')
export class AdminInventoryController {
  constructor(private readonly inventory: InventoryService) {}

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
}
