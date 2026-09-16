import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { AdminEmailController } from './admin-email.controller';
import { AdminMessagesController } from './admin-messages.controller';
import { EmailAdminService } from './email-admin.service';
import { EmailRateLimitService } from './email-rate-limit.service';
import { MailPublicController } from './mail-public.controller';
import { NotificationsService } from './notifications.service';
import { BrevoEmailService } from './brevo-email.service';
import { ProviderRuntimeModule } from '../providers/provider-runtime.module';

@Module({
  imports: [PrismaModule, ProviderRuntimeModule],
  controllers: [
    AdminEmailController,
    AdminMessagesController,
    MailPublicController,
  ],
  providers: [
    NotificationsService,
    EmailAdminService,
    BrevoEmailService,
    EmailRateLimitService,
  ],
  exports: [
    NotificationsService,
    EmailAdminService,
    BrevoEmailService,
    EmailRateLimitService,
  ],
})
export class NotificationsModule {}
