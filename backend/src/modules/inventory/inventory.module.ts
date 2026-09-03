import { Module } from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { InwardService } from './inward.service';
import { AdminInventoryController } from './admin-inventory.controller';

@Module({
  controllers: [AdminInventoryController],
  providers: [InventoryService, InwardService],
  exports: [InventoryService, InwardService],
})
export class InventoryModule {}
