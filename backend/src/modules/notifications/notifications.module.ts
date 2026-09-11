import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { AdminEmailController } from './admin-email.controller';
import { AdminMessagesController } from './admin-messages.controller';
import { EmailAdminService } from './email-admin.service';
import { EmailRateLimitService } from './email-rate-limit.service';
import { NotificationsService } from './notifications.service';
import { BrevoEmailService } from './brevo-email.service';
import { SnsSmsService } from './sns-sms.service';

@Module({
  imports: [PrismaModule],
  controllers: [AdminEmailController, AdminMessagesController],
  providers: [
    NotificationsService,
    EmailAdminService,
    BrevoEmailService,
    EmailRateLimitService,
    SnsSmsService,
  ],
  exports: [
    NotificationsService,
    EmailAdminService,
    BrevoEmailService,
    EmailRateLimitService,
    SnsSmsService,
  ],
})
export class NotificationsModule {}
