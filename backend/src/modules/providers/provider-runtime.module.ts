import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../../common/prisma/prisma.module';
import { ProviderRuntimeService } from './provider-runtime.service';

@Global()
@Module({
  imports: [PrismaModule],
  providers: [ProviderRuntimeService],
  exports: [ProviderRuntimeService],
})
export class ProviderRuntimeModule {}
