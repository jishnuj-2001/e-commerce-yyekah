import {
  Body,
  Controller,
  Headers,
  Logger,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/auth/public.decorator';
import { ProviderRuntimeService } from '../providers/provider-runtime.service';
import { TrackingWebhookService } from './tracking-webhook.service';

@Controller('webhooks/delhivery')
export class DelhiveryWebhookController {
  private readonly logger = new Logger(DelhiveryWebhookController.name);

  constructor(
    private readonly tracking: TrackingWebhookService,
    private readonly runtime: ProviderRuntimeService,
  ) {}

  @Public()
  @SkipThrottle()
  @Post('tracking')
  async ingestTracking(
    @Body() body: unknown,
    @Query('token') queryToken?: string,
    @Headers('x-delhivery-token') headerToken?: string,
  ) {
    const header = headerToken?.trim() || '';
    const query = queryToken?.trim() || '';
    // Prefer header; reject query-only tokens in prod to avoid access-log leaks.
    if (!header && query && this.runtime.current().envClass === 'prod') {
      throw new UnauthorizedException(
        'Use x-delhivery-token header (query token not allowed in prod)',
      );
    }
    this.tracking.assertWebhookToken(header || query);
    try {
      const results = await this.tracking.ingestRawBody(body, 'webhook');
      return { ok: true, results };
    } catch (e) {
      this.logger.error(`Delhivery webhook error: ${(e as Error).message}`);
      return { ok: false, error: (e as Error).message };
    }
  }
}
