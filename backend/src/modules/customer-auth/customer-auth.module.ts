import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CatalogModule } from '../catalog/catalog.module';
import { MarketsModule } from '../markets/markets.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CustomerAuthController } from './customer-auth.controller';
import { CustomerAuthService } from './customer-auth.service';
import { CustomerSavedService } from './customer-saved.service';

@Module({
  imports: [ConfigModule, CatalogModule, MarketsModule, NotificationsModule],
  controllers: [CustomerAuthController],
  providers: [CustomerAuthService, CustomerSavedService],
  exports: [CustomerAuthService, CustomerSavedService],
})
export class CustomerAuthModule {}
