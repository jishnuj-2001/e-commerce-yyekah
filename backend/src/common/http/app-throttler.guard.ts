import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Public + auth endpoints stay rate-limited.
 * Console GET lists skip throttle; admin writes get the global cap.
 * `/admin/auth/*` is never skipped (login/OTP).
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{
      originalUrl?: string;
      url?: string;
      method?: string;
    }>();
    const path = (req.originalUrl || req.url || '').split('?')[0];
    const method = (req.method || 'GET').toUpperCase();
    if (path.includes('/admin/auth')) return false;
    if (path.includes('/admin/')) {
      return method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
    }
    return false;
  }
}
