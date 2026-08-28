import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { PaymentsModule } from '../payments/payments.module';
import { AdminFinanceController } from './admin-finance.controller';
import { FinanceService } from './finance.service';

@Module({
  imports: [SettingsModule, PaymentsModule],
  controllers: [AdminFinanceController],
  providers: [FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
