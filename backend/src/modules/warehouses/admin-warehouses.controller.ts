import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import {
  IsBoolean,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { WarehousesService } from './warehouses.service';

class CreateWarehouseDto {
  @IsString()
  @MinLength(1)
  code!: string;

  @IsString()
  @MinLength(1)
  name!: string;

  @IsOptional()
  @IsString()
  phone?: string | null;

  @IsOptional()
  @IsString()
  email?: string | null;

  @IsString()
  @MinLength(1)
  line1!: string;

  @IsOptional()
  @IsString()
  line2?: string | null;

  @IsString()
  @MinLength(1)
  city!: string;

  @IsString()
  @MinLength(1)
  state!: string;

  @IsString()
  @MinLength(1)
  pincode!: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  shiprocketPickupName?: string | null;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  contactPersonName?: string | null;

  @IsOptional()
  @IsString()
  registeredName?: string | null;

  @IsOptional()
  @IsBoolean()
  returnSameAsPickup?: boolean;

  @IsOptional()
  @IsString()
  returnLine1?: string | null;

  @IsOptional()
  @IsString()
  returnPincode?: string | null;

  @IsOptional()
  @IsString()
  returnCity?: string | null;

  @IsOptional()
  @IsString()
  returnState?: string | null;
}

class UpdateWarehouseDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  phone?: string | null;

  @IsOptional()
  @IsString()
  email?: string | null;

  @IsOptional()
  @IsString()
  line1?: string;

  @IsOptional()
  @IsString()
  line2?: string | null;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  state?: string;

  @IsOptional()
  @IsString()
  pincode?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  shiprocketPickupName?: string | null;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  contactPersonName?: string | null;

  @IsOptional()
  @IsString()
  registeredName?: string | null;

  @IsOptional()
  @IsBoolean()
  returnSameAsPickup?: boolean;

  @IsOptional()
  @IsString()
  returnLine1?: string | null;

  @IsOptional()
  @IsString()
  returnPincode?: string | null;

  @IsOptional()
  @IsString()
  returnCity?: string | null;

  @IsOptional()
  @IsString()
  returnState?: string | null;
}

@Controller('admin/warehouses')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN, StaffRole.OPS)
export class AdminWarehousesController {
  constructor(private readonly warehouses: WarehousesService) {}

  /** Lookup for inventory / pick-pack / orders filters — not warehouse admin. */
  @Get()
  @Roles(
    StaffRole.OWNER,
    StaffRole.ADMIN,
    StaffRole.OPS,
    StaffRole.VIEWER,
  )
  @RequirePermission([
    'warehouses',
    'inventory',
    'pick_pack',
    'orders.read',
  ])
  list(@Query('activeOnly') activeOnly?: string) {
    return this.warehouses.list({
      activeOnly: activeOnly === '1' || activeOnly === 'true',
    });
  }

  @Get(':id')
  @Roles(
    StaffRole.OWNER,
    StaffRole.ADMIN,
    StaffRole.OPS,
    StaffRole.VIEWER,
  )
  @RequirePermission([
    'warehouses',
    'inventory',
    'pick_pack',
    'orders.read',
  ])
  get(@Param('id') id: string) {
    return this.warehouses.get(id);
  }

  @Post()
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  @RequirePermission('warehouses')
  create(@Body() body: CreateWarehouseDto) {
    return this.warehouses.create(body);
  }

  @Post(':id/activate')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  @RequirePermission('warehouses')
  activate(@Param('id') id: string) {
    return this.warehouses.activate(id);
  }

  @Patch(':id')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  @RequirePermission('warehouses')
  update(@Param('id') id: string, @Body() body: UpdateWarehouseDto) {
    return this.warehouses.update(id, body);
  }

  @Post(':id/delhivery')
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  @RequirePermission('warehouses')
  syncDelhivery(@Param('id') id: string) {
    return this.warehouses.syncToDelhivery(id);
  }
}
