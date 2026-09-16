import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CollectionsService } from './collections.service';

@Injectable()
export class CollectionsJobsService {
  private readonly logger = new Logger(CollectionsJobsService.name);
  private running = false;

  constructor(private readonly collections: CollectionsService) {}

  /** Promote due SCHEDULED collections → LIVE every five minutes. */
  @Cron('4,9,14,19,24,29,34,39,44,49,54,59 * * * *')
  async promoteScheduled() {
    if (this.running) return;
    this.running = true;
    try {
      const n = await this.collections.promoteDueScheduled();
      if (n > 0) {
        this.logger.log(`Promoted ${n} scheduled collection(s) to LIVE`);
      }
    } catch (err) {
      this.logger.warn(
        `Collection schedule promote failed: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    } finally {
      this.running = false;
    }
  }
}
