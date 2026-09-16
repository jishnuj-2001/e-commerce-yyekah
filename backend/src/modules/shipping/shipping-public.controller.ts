import { Controller, Get, Query, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as jwt from 'jsonwebtoken';
import { Public } from '../../common/auth/public.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DelhiveryApiService } from './delhivery-api.service';
import { estimateDeliveryDays } from './eta.util';
import { ShippingService } from './shipping.service';

function serviceabilityMessage(remark?: string): string {
  switch ((remark || '').toLowerCase()) {
    case 'not_serviceable':
      return 'We cannot deliver to this PIN yet';
    case 'invalid_pin':
      return 'Enter a valid 6-digit PIN';
    case '':
      return 'We cannot deliver to this PIN yet';
    default: {
      const human = (remark || '')
        .replace(/_/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return human
        ? human.charAt(0).toUpperCase() + human.slice(1)
        : 'We cannot deliver to this PIN yet';
    }
  }
}

@Controller('shipping')
export class ShippingPublicController {
  constructor(
    private readonly config: ConfigService,
    private readonly delhiveryApi: DelhiveryApiService,
    private readonly shipping: ShippingService,
    private readonly prisma: PrismaService,
  ) {}

  @Public()
  @Get('serviceability')
  async serviceability(@Query('pin') pin?: string) {
    const pincode = (pin || '').replace(/\D/g, '').slice(0, 6);
    if (pincode.length !== 6) {
      return { serviceable: false, reason: 'invalid_pin', estimatedDays: null };
    }

    const mode = (
      this.config.get<string>('SHIPPING_PROVIDER') || 'simulator'
    ).toLowerCase();
    const token = this.config.get<string>('DELHIVERY_API_TOKEN')?.trim();
    // ETA heuristic still uses a single origin (staging override / primary WH)
    const origin = await this.delhiveryApi.effectiveFromPin(null);

    if (mode === 'delhivery' && token) {
      try {
        // MCP: pincode serviceability = Token + filter_codes only (no pickup / o_pin).
        const lane = await this.delhiveryApi.isLaneServiceable({
          toPin: pincode,
        });
        return {
          serviceable: lane.serviceable,
          provider: lane.provider,
          toPin: pincode,
          pickupName:
            this.delhiveryApi.envPickupName() || undefined,
          estimatedDays: lane.serviceable
            ? estimateDeliveryDays(origin, pincode)
            : null,
          message: lane.serviceable
            ? `Deliverable in ~${estimateDeliveryDays(origin, pincode)} working days`
            : serviceabilityMessage(lane.remark),
          stagingHint:
            this.delhiveryApi.baseUrl().includes('staging') &&
            !lane.serviceable
              ? 'Staging TEST tokens use a limited pincode list — try a metro PIN (e.g. 560001, 110001, 400001) or re-check on prod.'
              : undefined,
        };
      } catch {
        /* fall through */
      }
    }

    const days = estimateDeliveryDays(origin, pincode);
    return {
      serviceable: true,
      provider: 'heuristic',
      estimatedDays: days,
      message: `Usually ${days} working days`,
    };
  }

  private optionalCustomerId(req: {
    headers: { authorization?: string };
  }): string | null {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) return null;
    const secret =
      this.config.get<string>('CUSTOMER_JWT_SECRET') ||
      'yyekah-dev-customer-secret-change-me';
    try {
      const payload = jwt.verify(header.slice(7), secret) as {
        sub?: string;
        typ?: string;
      };
      if (payload.typ && payload.typ !== 'customer') return null;
      return payload.sub || null;
    } catch {
      return null;
    }
  }

  @Public()
  @Get('quote')
  async quote(
    @Req() req: { headers: { authorization?: string } },
    @Query('toPin') toPin?: string,
    @Query('afterDiscountPaise') afterDiscountPaise?: string,
    @Query('weightG') weightG?: string,
  ) {
    let pin = (toPin || '').replace(/\D/g, '').slice(0, 6);
    if (pin.length !== 6) {
      const userId = this.optionalCustomerId(req);
      if (userId) {
        const addr = await this.prisma.address.findFirst({
          where: { userId },
          orderBy: { isDefault: 'desc' },
        });
        pin = (addr?.pincode || '').replace(/\D/g, '').slice(0, 6);
      }
    }
    const after = Math.max(0, Number(afterDiscountPaise) || 0);
    const weight = weightG ? Number(weightG) : undefined;
    return this.shipping.quoteShipping({
      toPin: pin.length === 6 ? pin : null,
      afterDiscountPaise: after,
      weightG: Number.isFinite(weight) ? weight : undefined,
    });
  }
}
