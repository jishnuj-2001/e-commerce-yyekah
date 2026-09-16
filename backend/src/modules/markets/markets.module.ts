import { Module } from '@nestjs/common';
import { AdminMarketsController } from './admin-markets.controller';
import { MarketDeliveryService } from './market-delivery.service';
import { MarketResolutionService } from './market-resolution.service';
import { MarketShippingService } from './market-shipping.service';
import { MarketsController } from './markets.controller';
import { MarketsService } from './markets.service';

@Module({
  controllers: [MarketsController, AdminMarketsController],
  providers: [
    MarketsService,
    MarketResolutionService,
    MarketShippingService,
    MarketDeliveryService,
  ],
  exports: [
    MarketsService,
    MarketResolutionService,
    MarketShippingService,
    MarketDeliveryService,
  ],
})
export class MarketsModule {}
