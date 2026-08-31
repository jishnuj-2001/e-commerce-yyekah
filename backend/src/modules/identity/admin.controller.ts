import { Controller, ForbiddenException, Get, UseGuards } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import type { AuthUser } from '../../common/auth/current-user.decorator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { IamService } from './iam.service';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminController {
  constructor(private readonly iam: IamService) {}

  @Get('me')
  @Roles(
    StaffRole.OWNER,
    StaffRole.ADMIN,
    StaffRole.OPS,
    StaffRole.VIEWER,
  )
  async me(@CurrentUser() user: AuthUser) {
    const staff = await this.iam.syncStaffFromCognito(user);
    if (!staff) {
      throw new ForbiddenException(
        'Not a registered console user. Add this email in Console → Users first.',
      );
    }
    const permissions = await this.iam.resolvePermissions(user);
    return {
      sub: user.sub,
      email: user.email,
      role: user.role,
      groups: user.groups,
      permissions,
      staffStatus: staff.staffStatus,
      consoleRole: staff.consoleRole ?? null,
    };
  }
}
