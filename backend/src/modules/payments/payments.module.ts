import { Module } from '@nestjs/common';
import { AdminPaymentsController } from './admin-payments.controller';
import { PaymentsService } from './payments.service';
import { ProviderRuntimeModule } from '../providers/provider-runtime.module';

@Module({
  imports: [ProviderRuntimeModule],
  controllers: [AdminPaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
