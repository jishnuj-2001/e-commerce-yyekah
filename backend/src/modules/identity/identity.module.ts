import { Module } from '@nestjs/common';
import { AuthModule } from '../../common/auth/auth.module';
import { AdminController } from './admin.controller';
import { IamController, AuditController } from './iam.controller';
import { IamService } from './iam.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminController, IamController, AuditController],
  providers: [IamService],
  exports: [IamService],
})
export class IdentityModule {}
