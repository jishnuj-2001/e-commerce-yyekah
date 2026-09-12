import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ProvidersService } from './providers.service';

@Injectable()
export class ProvidersJobsService {
  constructor(private readonly providers: ProvidersService) {}

  @Cron('*/15 * * * *')
  async pollProviders() {
    try {
      await this.providers.refreshAll('24h');
    } catch {
      // logged inside services
    }
  }
}
