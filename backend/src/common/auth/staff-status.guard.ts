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

    // Local mock auth does not require a DB staff row.
    if (this.config.get<string>('AUTH_DISABLED') === 'true') return true;

    const req = context.switchToHttp().getRequest<{ user?: AuthUser }>();
    const user = req.user;
    if (!user || user.role === StaffRole.CUSTOMER) return true;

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
      select: { staffStatus: true },
    });
  }
}
