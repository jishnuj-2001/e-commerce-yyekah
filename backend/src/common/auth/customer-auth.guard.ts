import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StaffRole, Prisma } from '@prisma/client';
import * as jwt from 'jsonwebtoken';
import type { Request } from 'express';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CustomerCognitoService } from './customer-cognito.service';
import { readCustomerAccessToken } from './session-cookies';
import { isStorefrontTestAuth } from './storefront-auth.util';
import { CustomerUser } from './current-customer.decorator';
import { resolveCustomerJwtSecret } from './customer-jwt-secret';

@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly customerCognito: CustomerCognitoService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<Request & { customer?: CustomerUser }>();
    const header = req.headers.authorization;
    const token =
      (header?.startsWith('Bearer ') ? header.slice(7) : undefined) ||
      readCustomerAccessToken(req);
    if (!token) {
      throw new UnauthorizedException('Sign in required');
    }

    if (this.tryCustomJwt(req, token)) return true;
    if (isStorefrontTestAuth(this.config)) {
      throw new UnauthorizedException('Invalid or expired session');
    }
    return this.verifyCognitoJwt(req, token);
  }

  /** Compact app JWT issued after OTP / Cognito complete. */
  private tryCustomJwt(
    req: Request & { customer?: CustomerUser },
    token: string,
  ): boolean {
    let secret: string;
    try {
      secret = resolveCustomerJwtSecret(this.config);
    } catch {
      return false;
    }
    try {
      const payload = jwt.verify(token, secret) as {
        sub: string;
        email?: string;
        phone?: string;
        typ?: string;
      };
      if (payload.typ !== 'customer' || !payload.sub) return false;
      req.customer = {
        userId: payload.sub,
        email: payload.email,
        phone: payload.phone,
        role: StaffRole.CUSTOMER,
      };
      return true;
    } catch {
      return false;
    }
  }

  private async verifyCognitoJwt(
    req: Request & { customer?: CustomerUser },
    token: string,
  ): Promise<boolean> {
    try {
      const payload = await this.customerCognito.verifyIdToken(token);
      const or: Prisma.UserWhereInput[] = [
        { customerCognitoSub: payload.sub },
        { cognitoSub: payload.sub, role: StaffRole.CUSTOMER },
      ];
      if (payload.email) {
        or.push({ email: payload.email, role: StaffRole.CUSTOMER });
      }
      const user = await this.prisma.user.findFirst({ where: { OR: or } });
      if (!user || user.role !== StaffRole.CUSTOMER) {
        throw new UnauthorizedException('Sign in required');
      }
      req.customer = {
        userId: user.id,
        email: user.email ?? payload.email,
        phone: user.phone ?? undefined,
        role: StaffRole.CUSTOMER,
      };
      return true;
    } catch (e) {
      if (e instanceof UnauthorizedException) throw e;
      throw new UnauthorizedException('Invalid or expired session');
    }
  }
}
