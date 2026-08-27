import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Public + auth endpoints stay rate-limited. Signed-in console traffic
 * (`/admin/*` except `/admin/auth/*`) is not — staff already need a cookie.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{
      originalUrl?: string;
      url?: string;
    }>();
    const path = (req.originalUrl || req.url || '').split('?')[0];
    if (path.includes('/admin/auth')) return false;
    if (path.includes('/admin/')) return true;
    return false;
  }
}
