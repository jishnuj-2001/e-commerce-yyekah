import { Module } from '@nestjs/common';
import { AdminFinanceController } from './admin-finance.controller';
import { FinanceService } from './finance.service';

@Module({
  controllers: [AdminFinanceController],
  providers: [FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
