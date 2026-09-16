import { Module, forwardRef } from '@nestjs/common';
import { CustomerAuthModule } from '../customer-auth/customer-auth.module';
import { FinanceModule } from '../finance/finance.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MediaModule } from '../media/media.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PaymentsModule } from '../payments/payments.module';
import { PaymentsController } from '../payments/payments.controller';
import { WebhookController } from '../payments/webhook.controller';
import { PromotionsModule } from '../promotions/promotions.module';
import { SettingsModule } from '../settings/settings.module';
import { ShippingModule } from '../shipping/shipping.module';
import { SupportModule } from '../support/support.module';
import { MarketsModule } from '../markets/markets.module';
import { AdminFulfillmentController } from './admin-fulfillment.controller';
import { AdminOrdersController } from './admin-orders.controller';
import { CheckoutController } from './checkout.controller';
import { MeOrdersController } from './me-orders.controller';
import { FulfillmentService } from './fulfillment.service';
import { OrdersJobsService } from './orders-jobs.service';
import { OrdersService } from './orders.service';
import { ProviderRuntimeModule } from '../providers/provider-runtime.module';

@Module({
  imports: [
    CustomerAuthModule,
    InventoryModule,
    MediaModule,
    PaymentsModule,
    NotificationsModule,
    PromotionsModule,
    SettingsModule,
    ShippingModule,
    FinanceModule,
    MarketsModule,
    forwardRef(() => SupportModule),
    ProviderRuntimeModule,
  ],
  controllers: [
    CheckoutController,
    MeOrdersController,
    AdminOrdersController,
    AdminFulfillmentController,
    WebhookController,
    PaymentsController,
  ],
  providers: [OrdersService, OrdersJobsService, FulfillmentService],
  exports: [OrdersService, FulfillmentService],
})
export class OrdersModule {}
