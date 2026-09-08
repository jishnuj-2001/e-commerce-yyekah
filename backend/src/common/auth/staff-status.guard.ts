import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { StaffRole, StaffStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from './current-user.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';
import {
  mockConsoleRoleName,
  mockPermissionsForRole,
  permissionsForDbStaff,
} from './permissions';

@Injectable()
export class StaffStatusGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = req.user;
    if (!user || user.role === StaffRole.CUSTOMER) return true;

    if (this.config.get<string>('AUTH_DISABLED') === 'true') {
      user.permissions = mockPermissionsForRole(user.role);
      const name = mockConsoleRoleName(user.role);
      user.consoleRole = name
        ? { id: `mock-${user.role.toLowerCase()}`, name }
        : null;
      user.staffStatus = StaffStatus.ACTIVE;
      return true;
    }

    const row = await this.findStaff(user);
    if (!row) {
      throw new ForbiddenException(
        'Not a registered console user. Add this email in Console → Users first.',
      );
    }
    if (row.staffStatus === StaffStatus.SUSPENDED) {
      throw new ForbiddenException('Account suspended');
    }
    if (row.staffStatus !== StaffStatus.ACTIVE) {
      throw new ForbiddenException('Staff account inactive');
    }

    user.role = row.role;
    user.staffStatus = row.staffStatus;
    user.consoleRole = row.consoleRole
      ? { id: row.consoleRole.id, name: row.consoleRole.name }
      : null;
    user.permissions = permissionsForDbStaff(
      row.role,
      row.consoleRole?.permissions,
    );
    if (row.email && !user.email) user.email = row.email;
    return true;
  }

  private findStaff(user: AuthUser) {
    const or: { cognitoSub?: string; email?: string }[] = [];
    if (user.sub) or.push({ cognitoSub: user.sub });
    const email = user.email?.trim().toLowerCase();
    if (email) or.push({ email });
    if (!or.length) return null;
    return this.prisma.user.findFirst({
      where: { OR: or, role: { not: StaffRole.CUSTOMER } },
      select: {
        role: true,
        email: true,
        staffStatus: true,
        consoleRole: { select: { id: true, name: true, permissions: true } },
      },
    });
  }
}
