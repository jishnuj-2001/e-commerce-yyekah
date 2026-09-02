import { Module } from '@nestjs/common';
import { MarketsModule } from '../markets/markets.module';
import { PromotionsModule } from '../promotions/promotions.module';
import { AdminCatalogController } from './admin-catalog.controller';
import { AdminMetaobjectsController } from './admin-metaobjects.controller';
import { AdminCatalogService } from './admin-catalog.service';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { MeProductQuestionsController } from './me-product-questions.controller';
import { MeProductReviewsController } from './me-product-reviews.controller';
import { MetaobjectsService } from './metaobjects.service';
import { ProductQuestionsService } from './product-questions.service';

@Module({
  imports: [PromotionsModule, MarketsModule],
  controllers: [
    CatalogController,
    AdminCatalogController,
    AdminMetaobjectsController,
    MeProductQuestionsController,
    MeProductReviewsController,
  ],
  providers: [
    CatalogService,
    AdminCatalogService,
    MetaobjectsService,
    ProductQuestionsService,
  ],
  exports: [
    CatalogService,
    AdminCatalogService,
    MetaobjectsService,
    ProductQuestionsService,
  ],
})
export class CatalogModule {}
