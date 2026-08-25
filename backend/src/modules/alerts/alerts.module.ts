import { Global, Module } from '@nestjs/common';
import { AlertsController } from './alerts.controller';
import { AlertsService, AuditService } from './alerts.service';

@Global()
@Module({
  controllers: [AlertsController],
  providers: [AlertsService, AuditService],
  exports: [AlertsService, AuditService],
})
export class AlertsModule {}
