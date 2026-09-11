import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminProvidersController } from './admin-providers.controller';
import { AwsCapacityService } from './aws-capacity.service';
import { AwsUsageService } from './aws-usage.service';
import { NeonUsageService } from './neon-usage.service';
import { ProvidersJobsService } from './providers-jobs.service';
import { ProvidersService } from './providers.service';
import { RetentionJobsService } from './retention-jobs.service';
import { BrevoUsageService } from './brevo-usage.service';
import { InfraSettingsService } from './infra-settings.service';

@Module({
  imports: [NotificationsModule],
  controllers: [AdminProvidersController],
  providers: [
    InfraSettingsService,
    BrevoUsageService,
    NeonUsageService,
    AwsCapacityService,
    AwsUsageService,
    ProvidersService,
    ProvidersJobsService,
    RetentionJobsService,
  ],
  exports: [ProvidersService, InfraSettingsService],
})
export class ProvidersModule {}
