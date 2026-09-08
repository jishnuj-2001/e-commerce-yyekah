import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { InventoryService } from './inventory.service';
import { InwardService } from './inward.service';
import { AdminInventoryController } from './admin-inventory.controller';

@Module({
  imports: [NotificationsModule],
  controllers: [AdminInventoryController],
  providers: [InventoryService, InwardService],
  exports: [InventoryService, InwardService],
})
export class InventoryModule {}
