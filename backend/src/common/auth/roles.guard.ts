import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { StaffRole } from '@prisma/client';
import { ROLES_KEY } from './roles.decorator';
import { AuthUser } from './current-user.decorator';
import { PERMISSION_KEY } from './require-permission.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<StaffRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const permission = this.reflector.getAllAndOverride<string>(PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!user) {
      throw new ForbiddenException('Not authenticated');
    }

    if (user.role === StaffRole.CUSTOMER) {
      throw new ForbiddenException('Staff only');
    }

    if (permission) {
      return true;
    }

    if (!required || required.length === 0) {
      return true;
    }

    if (
      user.role === StaffRole.OWNER ||
      user.role === StaffRole.ADMIN ||
      required.includes(user.role)
    ) {
      return true;
    }

    throw new ForbiddenException('Insufficient role');
  }
}
