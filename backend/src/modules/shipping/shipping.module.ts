import { Module, forwardRef } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { MarketsModule } from '../markets/markets.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { AdminShippingController } from './admin-shipping.controller';
import { AllocationService } from './allocation.service';
import { DelhiveryApiService } from './delhivery-api.service';
import { DeliverySimService } from './delivery-sim.service';
import { DelhiveryProvider } from './delhivery.provider';
import { DelhiveryWebhookController } from './delhivery-webhook.controller';
import { ShiprocketSimulator } from './shiprocket.simulator';
import { ShippingPublicController } from './shipping-public.controller';
import { ShippingService } from './shipping.service';
import { TrackingWebhookService } from './tracking-webhook.service';
import { ProviderRuntimeModule } from '../providers/provider-runtime.module';

@Module({
  imports: [
    forwardRef(() => NotificationsModule),
    SettingsModule,
    MarketsModule,
    InventoryModule,
    ProviderRuntimeModule,
  ],
  controllers: [
    AdminShippingController,
    DelhiveryWebhookController,
    ShippingPublicController,
  ],
  providers: [
    ShiprocketSimulator,
    DelhiveryProvider,
    DelhiveryApiService,
    AllocationService,
    TrackingWebhookService,
    DeliverySimService,
    ShippingService,
  ],
  exports: [
    ShippingService,
    TrackingWebhookService,
    DeliverySimService,
    DelhiveryProvider,
    DelhiveryApiService,
    AllocationService,
  ],
})
export class ShippingModule {}
