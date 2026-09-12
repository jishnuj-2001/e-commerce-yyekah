import { Module } from '@nestjs/common';
import { MarketsModule } from '../markets/markets.module';
import { AdminPromotionsController } from './admin-promotions.controller';
import { PromotionsController } from './promotions.controller';
import { PromotionsService } from './promotions.service';

@Module({
  imports: [MarketsModule],
  controllers: [AdminPromotionsController, PromotionsController],
  providers: [PromotionsService],
  exports: [PromotionsService],
})
export class PromotionsModule {}
