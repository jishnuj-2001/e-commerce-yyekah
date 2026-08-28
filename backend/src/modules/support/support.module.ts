import { Module, forwardRef } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { SettingsModule } from '../settings/settings.module';
import { FinanceModule } from '../finance/finance.module';
import { InventoryModule } from '../inventory/inventory.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ShippingModule } from '../shipping/shipping.module';
import { AdminSupportController } from './admin-support.controller';
import { MeSupportController } from './me-support.controller';
import { SupportService } from './support.service';

@Module({
  imports: [
    SettingsModule,
    PaymentsModule,
    InventoryModule,
    NotificationsModule,
    forwardRef(() => FinanceModule),
    forwardRef(() => ShippingModule),
  ],
  controllers: [AdminSupportController, MeSupportController],
  providers: [SupportService],
  exports: [SupportService],
})
export class SupportModule {}
