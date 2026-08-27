import { Body, Controller, Logger, Post } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/auth/public.decorator';
import {
  TrackingWebhookService,
  type DelhiveryScanPayload,
} from './tracking-webhook.service';

@Controller('webhooks/delhivery')
export class DelhiveryWebhookController {
  private readonly logger = new Logger(DelhiveryWebhookController.name);

  constructor(private readonly tracking: TrackingWebhookService) {}

  @Public()
  @SkipThrottle()
  @Post('tracking')
  async ingestTracking(
    @Body() body: DelhiveryScanPayload | DelhiveryScanPayload[],
  ) {
    const payloads = Array.isArray(body) ? body : [body];
    const results = [];
    for (const payload of payloads) {
      try {
        results.push(
          await this.tracking.ingestDelhiveryPayload(payload, 'webhook'),
        );
      } catch (e) {
        this.logger.error(`Delhivery webhook error: ${(e as Error).message}`);
        results.push({ ok: false, error: (e as Error).message });
      }
    }
    return { ok: true, results };
  }
}
