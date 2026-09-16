import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { CustomerAuthGuard } from './customer-auth.guard';

/** Attach customer when a valid session cookie exists; never 401 if missing/invalid. */
@Injectable()
export class OptionalCustomerAuthGuard implements CanActivate {
  constructor(private readonly customerAuth: CustomerAuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      await this.customerAuth.canActivate(context);
    } catch {
      /* guests and stale cookies still see published answers */
    }
    return true;
  }
}
