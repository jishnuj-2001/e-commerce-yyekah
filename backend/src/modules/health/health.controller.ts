import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/auth/public.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { classifyBrevoKey } from '../notifications/brevo-email.service';

@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Get()
  check() {
    return { status: 'ok' };
  }

  @Public()
  @Get('live')
  liveness() {
    return { status: 'ok' };
  }

  @Public()
  @Get('ready')
  async readiness() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException({ status: 'error' });
    }
    return { status: 'ok' };
  }

  @Get('details')
  async details() {
    const checks: Record<string, string> = {};

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.database = 'ok';
    } catch {
      checks.database = 'error';
    }

    const paymentsDisabled =
      this.config.get<string>('PAYMENTS_DISABLED') === 'true';
    const razorpayKey = this.config.get<string>('RAZORPAY_KEY_ID') || '';
    const razorpayOk =
      paymentsDisabled ||
      (razorpayKey.length > 8 && !razorpayKey.includes('replace-me'));
    checks.payments = razorpayOk ? 'ok' : 'missing';

    const jwt = this.config.get<string>('CUSTOMER_JWT_SECRET') || '';
    checks.customerJwt = jwt.length >= 16 ? 'ok' : 'weak';

    const transport = (this.config.get<string>('EMAIL_TRANSPORT') || '')
      .trim()
      .toLowerCase();
    const keyKind = classifyBrevoKey(
      this.config.get<string>('BREVO_API_KEY') || '',
    );
    checks.email =
      transport === 'mock'
        ? 'mock'
        : keyKind === 'api' || keyKind === 'unknown'
          ? 'brevo'
          : keyKind === 'smtp'
            ? 'brevo-smtp-key'
            : 'brevo-unconfigured';

    if (checks.database !== 'ok') {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'yyekah-api',
        checks,
        timestamp: new Date().toISOString(),
      });
    }

    const degraded = checks.payments !== 'ok' || checks.customerJwt !== 'ok';

    return {
      status: degraded ? 'degraded' : 'ok',
      service: 'yyekah-api',
      checks,
      timestamp: new Date().toISOString(),
    };
  }
}
