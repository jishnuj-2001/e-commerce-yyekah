import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { AuthUser } from './current-user.decorator';

/**
 * Staff vs customer gate only. Feature access is @RequirePermission.
 * @Roles metadata is ignored so named Console roles are not blocked by JWT lists.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    if (!user) {
      throw new ForbiddenException('Not authenticated');
    }

    if (user.role === StaffRole.CUSTOMER) {
      throw new ForbiddenException('Staff only');
    }

    return true;
  }
}
