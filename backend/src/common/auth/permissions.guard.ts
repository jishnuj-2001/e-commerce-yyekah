import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { StaffRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from './current-user.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';
import {
  OPS_PERMISSIONS,
  VIEWER_PERMISSIONS,
  hasPermission,
  parsePermissionList,
} from './permissions';
import { PERMISSION_KEY } from './require-permission.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const needed = this.reflector.getAllAndOverride<string | string[]>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!needed) return true;

    const req = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = req.user;
    if (!user) throw new ForbiddenException('Not authenticated');
    if (user.role === StaffRole.CUSTOMER) {
      throw new ForbiddenException('Staff only');
    }

    const granted = await this.resolvePermissions(user);
    const neededList = Array.isArray(needed) ? needed : [needed];
    const ok = neededList.some((p) => hasPermission(granted, p, false));
    if (!ok) {
      throw new ForbiddenException(
        `Missing permission: ${neededList.join(' or ')}`,
      );
    }
    return true;
  }

  async resolvePermissions(user: AuthUser): Promise<string[]> {
    if (user.role === StaffRole.OWNER || user.role === StaffRole.ADMIN) {
      return ['*'];
    }
    const or: { cognitoSub?: string; email?: string }[] = [];
    if (user.sub) or.push({ cognitoSub: user.sub });
    if (user.email) or.push({ email: user.email });
    const row =
      or.length === 0
        ? null
        : await this.prisma.user.findFirst({
            where: { OR: or, role: { not: StaffRole.CUSTOMER } },
            select: {
              consoleRole: { select: { permissions: true } },
            },
          });
    if (row?.consoleRole) {
      return parsePermissionList(row.consoleRole.permissions);
    }
    if (user.role === StaffRole.OPS) return [...OPS_PERMISSIONS];
    if (user.role === StaffRole.VIEWER) return [...VIEWER_PERMISSIONS];
    return [];
  }
}
