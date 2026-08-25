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
import { SupportModule } from '../support/support.module';
import { AdminOrdersController } from './admin-orders.controller';
import { CheckoutController } from './checkout.controller';
import { MeOrdersController } from './me-orders.controller';
import { OrdersController } from './orders.controller';
import { OrdersJobsService } from './orders-jobs.service';
import { OrdersService } from './orders.service';

@Module({
  imports: [
    CustomerAuthModule,
    InventoryModule,
    MediaModule,
    PaymentsModule,
    NotificationsModule,
    PromotionsModule,
    SettingsModule,
    FinanceModule,
    forwardRef(() => SupportModule),
  ],
  controllers: [
    CheckoutController,
    OrdersController,
    MeOrdersController,
    AdminOrdersController,
    WebhookController,
    PaymentsController,
  ],
  providers: [OrdersService, OrdersJobsService],
  exports: [OrdersService],
})
export class OrdersModule {}
