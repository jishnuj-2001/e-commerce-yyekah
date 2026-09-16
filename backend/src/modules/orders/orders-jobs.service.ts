import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { OrdersService } from './orders.service';

@Injectable()
export class OrdersJobsService {
  private readonly logger = new Logger(OrdersJobsService.name);
  private running = false;

  constructor(private readonly orders: OrdersService) {}

  /** Every 15 minutes, offset from other database-backed jobs. */
  @Cron('2,17,32,47 * * * *')
  async sweepStalePending() {
    if (this.running) return;
    this.running = true;
    try {
      const released = await this.orders.releaseExpiredPending(30);
      if (released > 0) {
        this.logger.log(`Released ${released} stale pending-payment hold(s)`);
      }
    } catch (err) {
      this.logger.warn(
        `Stale-order sweep failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.running = false;
    }
  }
}
