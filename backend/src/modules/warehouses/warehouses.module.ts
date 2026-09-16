import { Module } from '@nestjs/common';
import { ShippingModule } from '../shipping/shipping.module';
import { AdminWarehousesController } from './admin-warehouses.controller';
import { WarehousesService } from './warehouses.service';

/** Locations sync ClientWarehouse create/edit through ShippingModule. */
@Module({
  imports: [ShippingModule],
  controllers: [AdminWarehousesController],
  providers: [WarehousesService],
  exports: [WarehousesService],
})
export class WarehousesModule {}
