import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { StaffRole } from '@prisma/client';

export type CustomerUser = {
  userId: string;
  email?: string;
  phone?: string;
  role: StaffRole;
};

export const CurrentCustomer = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CustomerUser | undefined => {
    const req = ctx.switchToHttp().getRequest<{ customer?: CustomerUser }>();
    return req.customer;
  },
);
