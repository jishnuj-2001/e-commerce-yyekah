import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { AdminFinanceController } from './admin-finance.controller';
import { FinanceService } from './finance.service';

@Module({
  imports: [SettingsModule],
  controllers: [AdminFinanceController],
  providers: [FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
