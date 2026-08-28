import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { AdminEmailController } from './admin-email.controller';
import { AdminMessagesController } from './admin-messages.controller';
import { EmailAdminService } from './email-admin.service';
import { Msg91Service } from './msg91.service';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [PrismaModule],
  controllers: [AdminEmailController, AdminMessagesController],
  providers: [NotificationsService, EmailAdminService, Msg91Service],
  exports: [NotificationsService, Msg91Service],
})
export class NotificationsModule {}
