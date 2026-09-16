import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ProvidersService } from './providers.service';

@Injectable()
export class ProvidersJobsService {
  private readonly logger = new Logger(ProvidersJobsService.name);
  private running = false;

  constructor(private readonly providers: ProvidersService) {}

  /** Twice hourly, staggered away from database maintenance jobs. */
  @Cron('7,37 * * * *')
  async pollProviders() {
    if (this.running) return;
    this.running = true;
    try {
      await this.providers.refreshAll('24h');
    } catch (err) {
      this.logger.warn(
        `Provider poll failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.running = false;
    }
  }

  /** Daily full S3 inventory; frequent polls reuse cached/persisted inventory. */
  @Cron('10 4 * * *')
  async refreshS3Inventory() {
    if (this.running) return;
    this.running = true;
    try {
      await this.providers.refreshS3Inventory();
    } catch (err) {
      this.logger.warn(
        `S3 inventory refresh failed: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    } finally {
      this.running = false;
    }
  }
}
