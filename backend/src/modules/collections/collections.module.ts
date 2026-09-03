import { Module } from '@nestjs/common';
import {
  AdminCollectionsController,
  CollectionsController,
} from './collections.controller';
import { CollectionsService } from './collections.service';
import { CollectionsJobsService } from './collections-jobs.service';
import { ModelsService } from './models.service';
import { MarketsModule } from '../markets/markets.module';
import { BadgesService } from './badges.service';
import { InterestService } from './interest.service';
import {
  AdminModelsController,
  AdminBadgesController,
  AdminDemandController,
  InterestController,
} from './catalog-extras.controller';

@Module({
  imports: [MarketsModule],
  controllers: [
    CollectionsController,
    AdminCollectionsController,
    AdminModelsController,
    AdminBadgesController,
    AdminDemandController,
    InterestController,
  ],
  providers: [
    CollectionsService,
    CollectionsJobsService,
    ModelsService,
    BadgesService,
    InterestService,
  ],
  exports: [
    CollectionsService,
    ModelsService,
    BadgesService,
    InterestService,
  ],
})
export class CollectionsModule {}
