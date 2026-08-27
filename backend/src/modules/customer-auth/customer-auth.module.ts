import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CustomerAuthGuard } from '../../common/auth/customer-auth.guard';
import { CatalogModule } from '../catalog/catalog.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CustomerAuthController } from './customer-auth.controller';
import { CustomerAuthService } from './customer-auth.service';
import { CustomerSavedService } from './customer-saved.service';

@Module({
  imports: [ConfigModule, CatalogModule, NotificationsModule],
  controllers: [CustomerAuthController],
  providers: [CustomerAuthService, CustomerSavedService, CustomerAuthGuard],
  exports: [CustomerAuthService, CustomerSavedService, CustomerAuthGuard],
})
export class CustomerAuthModule {}
