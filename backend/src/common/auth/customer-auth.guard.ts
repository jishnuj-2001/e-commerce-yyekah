import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StaffRole } from '@prisma/client';
import * as jwt from 'jsonwebtoken';
import type { Request } from 'express';
import { readCustomerAccessToken } from './session-cookies';
import { CustomerUser } from './current-customer.decorator';

@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<
      Request & { customer?: CustomerUser }
    >();
    const header = req.headers.authorization;
    const token =
      (header?.startsWith('Bearer ') ? header.slice(7) : undefined) ||
      readCustomerAccessToken(req);
    if (!token) {
      throw new UnauthorizedException('Sign in required');
    }
    const secret =
      this.config.get<string>('CUSTOMER_JWT_SECRET') ||
      'yyekah-dev-customer-secret-change-me';
    try {
      const payload = jwt.verify(token, secret) as {
        sub: string;
        email?: string;
        phone?: string;
        role?: string;
        typ?: string;
      };
      if (payload.typ && payload.typ !== 'customer') {
        throw new UnauthorizedException('Invalid token type');
      }
      req.customer = {
        userId: payload.sub,
        email: payload.email,
        phone: payload.phone,
        role: StaffRole.CUSTOMER,
      };
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired session');
    }
  }
}
