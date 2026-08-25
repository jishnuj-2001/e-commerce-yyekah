import { Module } from '@nestjs/common';
import { AdminShippingController } from './admin-shipping.controller';
import { ShiprocketSimulator } from './shiprocket.simulator';
import { ShippingService } from './shipping.service';

@Module({
  controllers: [AdminShippingController],
  providers: [ShiprocketSimulator, ShippingService],
  exports: [ShippingService],
})
export class ShippingModule {}
