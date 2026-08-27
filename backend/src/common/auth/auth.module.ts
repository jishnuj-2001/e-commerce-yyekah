import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from './jwt.strategy';
import { JwtAuthGuard } from './jwt-auth.guard';
import { StaffAuthService } from './staff-auth.service';
import { RolesGuard } from './roles.guard';
import { PermissionsGuard } from './permissions.guard';
import { StaffStatusGuard } from './staff-status.guard';

@Global()
@Module({
  imports: [ConfigModule, PassportModule.register({ defaultStrategy: 'jwt' })],
  providers: [
    JwtStrategy,
    JwtAuthGuard,
    StaffAuthService,
    RolesGuard,
    PermissionsGuard,
    StaffStatusGuard,
  ],
  exports: [
    JwtAuthGuard,
    StaffAuthService,
    RolesGuard,
    PermissionsGuard,
    StaffStatusGuard,
    PassportModule,
  ],
})
export class AuthModule {}
