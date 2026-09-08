import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { StaffRole } from '@prisma/client';

export type AuthUser = {
  sub: string;
  email?: string;
  role: StaffRole;
  groups: string[];
  permissions?: string[];
  staffStatus?: string;
  consoleRole?: { id: string; name: string } | null;
};

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | undefined => {
    const request = ctx.switchToHttp().getRequest<{ user?: AuthUser }>();
    return request.user;
  },
);
