import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { StaffRole } from '@prisma/client';
import { AuthUser } from './current-user.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';
import { hasPermission } from './permissions';
import { PERMISSION_KEY } from './require-permission.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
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

    const granted = user.permissions ?? [];
    const neededList = Array.isArray(needed) ? needed : [needed];
    const ok = neededList.some((p) => hasPermission(granted, p, false));
    if (!ok) {
      throw new ForbiddenException(
        `Missing permission: ${neededList.join(' or ')}`,
      );
    }
    return true;
  }
}
