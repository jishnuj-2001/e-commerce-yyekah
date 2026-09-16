import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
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
import { RequestVolumeInterceptor } from './request-volume.interceptor';
import { RequestVolumeService } from './request-volume.service';
import { ProviderRuntimeModule } from './provider-runtime.module';

@Module({
  imports: [NotificationsModule, ProviderRuntimeModule],
  controllers: [AdminProvidersController],
  providers: [
    InfraSettingsService,
    BrevoUsageService,
    NeonUsageService,
    AwsCapacityService,
    RequestVolumeService,
    AwsUsageService,
    ProvidersService,
    ProvidersJobsService,
    RetentionJobsService,
    {
      provide: APP_INTERCEPTOR,
      useClass: RequestVolumeInterceptor,
    },
  ],
  exports: [ProvidersService, InfraSettingsService, ProviderRuntimeModule],
})
export class ProvidersModule {}
