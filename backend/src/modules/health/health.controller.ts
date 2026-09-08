import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/auth/public.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';

@Controller('health')
@SkipThrottle()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Get()
  async check() {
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
    const region = (this.config.get<string>('AWS_REGION') || '').trim();
    checks.email =
      transport === 'ses' || (transport !== 'mock' && region) ? 'ses' : 'mock';

    if (checks.database !== 'ok') {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'yyekah-api',
        checks,
        timestamp: new Date().toISOString(),
      });
    }

    const degraded =
      checks.payments !== 'ok' || checks.customerJwt !== 'ok';

    return {
      status: degraded ? 'degraded' : 'ok',
      service: 'yyekah-api',
      checks,
      timestamp: new Date().toISOString(),
    };
  }
}
