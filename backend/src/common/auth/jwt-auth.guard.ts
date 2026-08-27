import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { StaffRole } from '@prisma/client';
import { IS_PUBLIC_KEY } from './public.decorator';
import { AuthUser } from './current-user.decorator';
import { readStaffAccessToken } from './session-cookies';
import { StaffAuthService } from './staff-auth.service';

const ROLE_HEADER = 'x-mock-role';

function parseRole(value?: string): StaffRole {
  const upper = (value || 'VIEWER').toUpperCase();
  if (upper in StaffRole) {
    return StaffRole[upper as keyof typeof StaffRole];
  }
  return StaffRole.VIEWER;
}

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
    private readonly staffAuth: StaffAuthService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    if (this.config.get<string>('AUTH_DISABLED') === 'true') {
      const req = context.switchToHttp().getRequest<{
        headers: Record<string, string | undefined>;
        cookies?: Record<string, string>;
        user?: AuthUser;
      }>();
      const cookieToken = readStaffAccessToken(req as never);
      if (cookieToken) {
        const mock = this.staffAuth.verifyMockAccessToken(cookieToken);
        if (mock) {
          req.user = {
            sub: mock.sub,
            email: mock.email,
            role: mock.role,
            groups: mock.groups,
          };
          return true;
        }
      }
      const role = parseRole(req.headers[ROLE_HEADER]);
      req.user = {
        sub: `local-mock-${role}`,
        email: `${String(role).toLowerCase()}@yyekah.local`,
        role,
        groups: [role],
      };
      return true;
    }

    return (await super.canActivate(context)) as boolean;
  }

  handleRequest<TUser>(err: Error | null, user: TUser): TUser {
    if (err || !user) {
      throw err || new UnauthorizedException('Invalid or missing token');
    }
    return user;
  }
}
