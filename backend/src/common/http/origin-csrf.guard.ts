import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import {
  CUSTOMER_ACCESS_COOKIE,
  CUSTOMER_REFRESH_COOKIE,
  STAFF_ACCESS_COOKIE,
  STAFF_REFRESH_COOKIE,
} from '../auth/session-cookies';
import {
  allowedCorsOrigins,
  isAllowedOrigin,
  originFromReferer,
} from './cors-origins';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class OriginCsrfGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const method = (req.method || 'GET').toUpperCase();
    if (SAFE_METHODS.has(method)) return true;

    const path = (req.originalUrl || req.url || '').split('?')[0];
    if (path.includes('/webhooks')) return true;
    if (path.includes('/mail/unsubscribe')) return true;

    const allowed = allowedCorsOrigins(this.config);
    const headerOrigin =
      typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const origin =
      headerOrigin ||
      originFromReferer(
        typeof req.headers.referer === 'string'
          ? req.headers.referer
          : undefined,
      ) ||
      undefined;

    // Browser calls send Origin. Reject unknown sites even without cookies
    // (JSON CSRF / stolen-session POSTs from a fake origin).
    if (origin) {
      if (!isAllowedOrigin(origin, allowed)) {
        throw new ForbiddenException('Request origin is not allowed');
      }
      return true;
    }

    const cookies = req.cookies || {};
    const hasAuthCookie = Boolean(
      cookies[CUSTOMER_ACCESS_COOKIE] ||
        cookies[CUSTOMER_REFRESH_COOKIE] ||
        cookies[STAFF_ACCESS_COOKIE] ||
        cookies[STAFF_REFRESH_COOKIE],
    );
    const production =
      (this.config.get<string>('NODE_ENV') || '').trim().toLowerCase() ===
      'production';
    // Cookie session with no Origin/Referer is not a normal browser POST.
    if (hasAuthCookie && production) {
      throw new ForbiddenException('Request origin is not allowed');
    }
    return true;
  }
}
