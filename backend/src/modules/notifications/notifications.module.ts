import { Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { AdminEmailController } from './admin-email.controller';
import { EmailAdminService } from './email-admin.service';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [PrismaModule],
  controllers: [AdminEmailController],
  providers: [NotificationsService, EmailAdminService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
