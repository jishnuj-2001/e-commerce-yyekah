import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { StaffRole, StaffStatus } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthUser } from '../../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { AuditService } from '../alerts/alerts.service';
import { IamService } from './iam.service';

class UpsertRoleDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  description?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  permissions?: string[];
}

class CreateRoleDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  description?: string;

  @IsArray()
  @IsString({ each: true })
  permissions!: string[];
}

class UpdateStaffDto {
  @IsOptional()
  @IsEnum(StaffRole)
  role?: StaffRole;

  @IsOptional()
  @IsString()
  consoleRoleId?: string | null;

  @IsOptional()
  @IsEnum(StaffStatus)
  staffStatus?: StaffStatus;
}

class CreateStaffDto {
  @IsString()
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsEnum(StaffRole)
  role!: StaffRole;

  @IsOptional()
  @IsString()
  consoleRoleId?: string | null;
}

@Controller('admin/iam')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN)
@RequirePermission('iam')
export class IamController {
  constructor(private readonly iam: IamService) {}

  @Get('permissions')
  permissions() {
    return this.iam.catalog();
  }

  @Get('roles')
  roles() {
    return this.iam.listRoles();
  }

  @Post('roles')
  createRole(@Body() body: CreateRoleDto, @CurrentUser() actor: AuthUser) {
    return this.iam.createRole({ ...body, actor });
  }

  @Patch('roles/:id')
  updateRole(
    @Param('id') id: string,
    @Body() body: UpsertRoleDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.iam.updateRole({ id, ...body, actor });
  }

  @Delete('roles/:id')
  deleteRole(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.iam.deleteRole(id, actor);
  }

  @Get('users')
  users() {
    return this.iam.listUsers();
  }

  @Post('users')
  createUser(@Body() body: CreateStaffDto, @CurrentUser() actor: AuthUser) {
    return this.iam.createStaff({ ...body, actor });
  }

  @Patch('users/:id')
  updateUser(
    @Param('id') id: string,
    @Body() body: UpdateStaffDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.iam.updateUser({ userId: id, actor, ...body });
  }
}

@Controller('admin/audit')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(StaffRole.OWNER, StaffRole.ADMIN)
@RequirePermission('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Query('take') take?: string) {
    return this.audit.list({ take: take ? Number(take) : 80 });
  }
}
