import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StaffRole } from '@prisma/client';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthUser } from '../../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import {
  mockConsoleRoleName,
  mockPermissionsForRole,
} from '../../common/auth/permissions';
import { IamService } from './iam.service';

class UpdateMeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;
}

const STAFF_ROLES = [
  StaffRole.OWNER,
  StaffRole.ADMIN,
  StaffRole.OPS,
  StaffRole.VIEWER,
] as const;

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
  constructor(
    private readonly iam: IamService,
    private readonly config: ConfigService,
  ) {}

  @Get('me')
  @Roles(...STAFF_ROLES)
  async me(@CurrentUser() user: AuthUser) {
    if (this.config.get<string>('AUTH_DISABLED') === 'true') {
      const staff = await this.iam.findStaff(user);
      const roleLabel = mockConsoleRoleName(user.role);
      return {
        sub: user.sub,
        email: user.email,
        name:
          staff?.name ||
          user.email?.split('@')[0] ||
          roleLabel ||
          'Staff',
        role: user.role,
        groups: user.groups,
        permissions: user.permissions ?? mockPermissionsForRole(user.role),
        staffStatus: staff?.staffStatus ?? 'ACTIVE',
        consoleRole: staff?.consoleRole
          ? { id: staff.consoleRole.id, name: staff.consoleRole.name }
          : roleLabel
            ? { id: `mock-${user.role.toLowerCase()}`, name: roleLabel }
            : null,
      };
    }

    const staff = await this.iam.syncStaffFromCognito(user);
    if (!staff) {
      throw new ForbiddenException(
        'Not a registered console user. Add this email in Console → Users first.',
      );
    }
    const permissions = await this.iam.resolvePermissions({
      ...user,
      role: staff.role,
    });
    return {
      sub: user.sub,
      email: user.email || staff.email || undefined,
      name: staff.name || user.email?.split('@')[0] || 'Staff',
      role: staff.role,
      groups: user.groups,
      permissions,
      staffStatus: staff.staffStatus,
      consoleRole: staff.consoleRole
        ? { id: staff.consoleRole.id, name: staff.consoleRole.name }
        : null,
    };
  }

  @Patch('me')
  @Roles(...STAFF_ROLES)
  async updateMe(@CurrentUser() user: AuthUser, @Body() body: UpdateMeDto) {
    if (this.config.get<string>('AUTH_DISABLED') === 'true') {
      const staff = await this.iam.findStaff(user);
      if (!staff) {
        return { name: body.name.trim() };
      }
    }
    const updated = await this.iam.updateMyName(user, body.name);
    return { name: updated.name };
  }
}
