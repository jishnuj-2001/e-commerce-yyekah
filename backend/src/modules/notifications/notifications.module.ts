import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { AdminEmailController } from './admin-email.controller';
import { AdminMessagesController } from './admin-messages.controller';
import { EmailAdminService } from './email-admin.service';
import { EmailRateLimitService } from './email-rate-limit.service';
import { NotificationsService } from './notifications.service';
import { SesEmailService } from './ses-email.service';
import { SnsSmsService } from './sns-sms.service';

@Module({
  imports: [PrismaModule],
  controllers: [AdminEmailController, AdminMessagesController],
  providers: [
    NotificationsService,
    EmailAdminService,
    SesEmailService,
    EmailRateLimitService,
    SnsSmsService,
  ],
  exports: [
    NotificationsService,
    EmailAdminService,
    SesEmailService,
    EmailRateLimitService,
    SnsSmsService,
  ],
})
export class NotificationsModule {}
