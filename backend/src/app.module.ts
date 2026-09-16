import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppThrottlerGuard } from './common/http/app-throttler.guard';
import { OriginCsrfGuard } from './common/http/origin-csrf.guard';
import { AuthModule } from './common/auth/auth.module';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard';
import { AllExceptionsFilter } from './common/errors/http-exception.filter';
import { PrismaModule } from './common/prisma/prisma.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { ContentModule } from './modules/content/content.module';
import { CustomerAuthModule } from './modules/customer-auth/customer-auth.module';
import { CustomersModule } from './modules/customers/customers.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { HealthModule } from './modules/health/health.module';
import { IdentityModule } from './modules/identity/identity.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { MediaModule } from './modules/media/media.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { PromotionsModule } from './modules/promotions/promotions.module';
import { SettingsModule } from './modules/settings/settings.module';
import { SupportModule } from './modules/support/support.module';
import { FinanceModule } from './modules/finance/finance.module';
import { WarehousesModule } from './modules/warehouses/warehouses.module';
import { ShippingModule } from './modules/shipping/shipping.module';
import { AnnouncementsModule } from './modules/announcements/announcements.module';
import { AlertsModule } from './modules/alerts/alerts.module';
import { ProvidersModule } from './modules/providers/providers.module';
import { ProviderRuntimeModule } from './modules/providers/provider-runtime.module';
import { CollectionsModule } from './modules/collections/collections.module';
import { StorefrontBarModule } from './modules/storefront-bar/storefront-bar.module';
import { MarketsModule } from './modules/markets/markets.module';
import { PermissionsGuard } from './common/auth/permissions.guard';
import { StaffStatusGuard } from './common/auth/staff-status.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
    }),
    PrismaModule,
    ProviderRuntimeModule,
    AuthModule,
    CustomerAuthModule,
    HealthModule,
    CatalogModule,
    IdentityModule,
    InventoryModule,
    PaymentsModule,
    NotificationsModule,
    PromotionsModule,
    SettingsModule,
    ContentModule,
    CustomersModule,
    DashboardModule,
    OrdersModule,
    MediaModule,
    SupportModule,
    FinanceModule,
    WarehousesModule,
    ShippingModule,
    AnnouncementsModule,
    AlertsModule,
    ProvidersModule,
    CollectionsModule,
    MarketsModule,
    StorefrontBarModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_GUARD,
      useClass: AppThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: OriginCsrfGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: StaffStatusGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionsGuard,
    },
  ],
})
export class AppModule {}
