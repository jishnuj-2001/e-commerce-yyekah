import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { PrismaModule } from '../prisma/prisma.module';
import { CustomerAuthGuard } from './customer-auth.guard';
import { OptionalCustomerAuthGuard } from './optional-customer-auth.guard';
import { CustomerCognitoService } from './customer-cognito.service';
import { JwtStrategy } from './jwt.strategy';
import { JwtAuthGuard } from './jwt-auth.guard';
import { StaffAuthService } from './staff-auth.service';
import { RolesGuard } from './roles.guard';
import { PermissionsGuard } from './permissions.guard';
import { StaffStatusGuard } from './staff-status.guard';
import { ProviderRuntimeModule } from '../../modules/providers/provider-runtime.module';

@Global()
@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    ProviderRuntimeModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
  ],
  providers: [
    JwtStrategy,
    JwtAuthGuard,
    StaffAuthService,
    CustomerCognitoService,
    CustomerAuthGuard,
    OptionalCustomerAuthGuard,
    RolesGuard,
    PermissionsGuard,
    StaffStatusGuard,
  ],
  exports: [
    JwtAuthGuard,
    StaffAuthService,
    CustomerCognitoService,
    CustomerAuthGuard,
    OptionalCustomerAuthGuard,
    RolesGuard,
    PermissionsGuard,
    StaffStatusGuard,
    PassportModule,
  ],
})
export class AuthModule {}
