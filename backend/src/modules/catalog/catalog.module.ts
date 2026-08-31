import { Module } from '@nestjs/common';
import { PromotionsModule } from '../promotions/promotions.module';
import { AdminCatalogController } from './admin-catalog.controller';
import { AdminMetaobjectsController } from './admin-metaobjects.controller';
import { AdminCatalogService } from './admin-catalog.service';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { MetaobjectsService } from './metaobjects.service';

@Module({
  imports: [PromotionsModule],
  controllers: [
    CatalogController,
    AdminCatalogController,
    AdminMetaobjectsController,
  ],
  providers: [CatalogService, AdminCatalogService, MetaobjectsService],
  exports: [CatalogService, AdminCatalogService, MetaobjectsService],
})
export class CatalogModule {}
