import { Module } from '@nestjs/common';
import { MarketsModule } from '../markets/markets.module';
import { PromotionsModule } from '../promotions/promotions.module';
import { AdminStorefrontBarController } from './admin-storefront-bar.controller';
import { StorefrontBarController } from './storefront-bar.controller';
import { StorefrontBarService } from './storefront-bar.service';

@Module({
  imports: [MarketsModule, PromotionsModule],
  controllers: [StorefrontBarController, AdminStorefrontBarController],
  providers: [StorefrontBarService],
  exports: [StorefrontBarService],
})
export class StorefrontBarModule {}
