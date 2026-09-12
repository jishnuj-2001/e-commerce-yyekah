import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import { RequestVolumeService } from './request-volume.service';

@Injectable()
export class RequestVolumeInterceptor implements NestInterceptor {
  constructor(private readonly volume: RequestVolumeService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<
      Request & {
        user?: { userId?: string; sub?: string };
        customer?: { userId?: string };
      }
    >();
    const path = (req.originalUrl || req.url || '').split('?')[0];
    if (
      path.includes('/health') ||
      path.includes('/providers/status') ||
      path.includes('/providers/history')
    ) {
      return next.handle();
    }
    return next.handle().pipe(
      tap(() => {
        if (req.customer?.userId) {
          this.volume.hit('customer');
          return;
        }
        if (req.user?.userId || req.user?.sub) {
          this.volume.hit('staff');
          return;
        }
        this.volume.hit('public');
      }),
    );
  }
}
