import {
  Body,
  Controller,
  Headers,
  Logger,
  Post,
  Query,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/auth/public.decorator';
import { TrackingWebhookService } from './tracking-webhook.service';

@Controller('webhooks/delhivery')
export class DelhiveryWebhookController {
  private readonly logger = new Logger(DelhiveryWebhookController.name);

  constructor(private readonly tracking: TrackingWebhookService) {}

  @Public()
  @SkipThrottle()
  @Post('tracking')
  async ingestTracking(
    @Body() body: unknown,
    @Query('token') queryToken?: string,
    @Headers('x-delhivery-token') headerToken?: string,
  ) {
    this.tracking.assertWebhookToken(headerToken || queryToken);
    try {
      const results = await this.tracking.ingestRawBody(body, 'webhook');
      return { ok: true, results };
    } catch (e) {
      this.logger.error(`Delhivery webhook error: ${(e as Error).message}`);
      return { ok: false, error: (e as Error).message };
    }
  }
}
