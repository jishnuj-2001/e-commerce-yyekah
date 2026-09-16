import { BadRequestException } from '@nestjs/common';
import type { ResolvedMarket } from '../markets/market-resolution.service';

export function normalizeCountryCode(code?: string | null): string {
  return (code ?? 'IN').trim().toUpperCase();
}

export function marketAllowsCountry(
  market: ResolvedMarket,
  countryCode: string,
): boolean {
  const cc = normalizeCountryCode(countryCode);
  return market.countryCodes.some((c) => c.toUpperCase() === cc);
}

export function assertMarketCountryMatch(
  market: ResolvedMarket,
  countryCode: string,
): void {
  if (!marketAllowsCountry(market, countryCode)) {
    throw new BadRequestException(
      'Shipping country must match your selected market. Update Ship to or use an address in that region.',
    );
  }
}

export function isIndiaCountry(countryCode: string): boolean {
  return normalizeCountryCode(countryCode) === 'IN';
}

/** Whether a market uses India domestic Delhivery / PIN serviceability. */
export function isIndiaMarket(market?: {
  countryCodes?: string[];
  handle?: string;
  isPrimary?: boolean;
} | null): boolean {
  if (!market) return true;
  if (market.countryCodes?.some((c) => c.toUpperCase() === 'IN')) return true;
  if (market.handle?.trim().toLowerCase() === 'india') return true;
  return Boolean(market.isPrimary && !market.countryCodes?.length);
}

/** India: 6-digit PIN. International: 3–12 alphanumeric postal codes. */
export function normalizePostalCode(
  raw: string,
  countryCode: string,
): string {
  const cc = normalizeCountryCode(countryCode);
  const trimmed = raw.trim();
  if (cc === 'IN') {
    const digits = trimmed.replace(/\D/g, '');
    if (!/^[1-9]\d{5}$/.test(digits)) {
      throw new BadRequestException('Valid 6-digit PIN code required');
    }
    return digits;
  }
  const postal = trimmed.replace(/\s+/g, ' ').slice(0, 16);
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]{1,11}[A-Za-z0-9]$/.test(postal)) {
    throw new BadRequestException('Valid postal code required');
  }
  return postal.toUpperCase();
}

const COUNTRY_PRIMARY_DIAL: Record<string, string> = {
  IN: '91',
  US: '1',
  CA: '1',
  GB: '44',
  AE: '971',
  AU: '61',
  SG: '65',
  DE: '49',
  FR: '33',
  IT: '39',
  ES: '34',
  NL: '31',
  BE: '32',
  AT: '43',
  PT: '351',
  IE: '353',
};

/** E.164 phone — required at checkout for all markets. */
export function normalizeCheckoutPhoneE164(phone?: string): string {
  if (!phone?.trim()) {
    throw new BadRequestException('Valid phone number required');
  }
  const compact = phone.trim().replace(/[\s()-]/g, '');
  if (/^\+[1-9]\d{7,14}$/.test(compact)) {
    return compact;
  }
  const digits = compact.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+${digits}`;
  }
  throw new BadRequestException('Valid phone number required');
}

/** Phone dial + length must match delivery country (anti-tamper). */
export function assertPhoneMatchesCountry(
  phoneE164: string,
  countryCode: string,
): void {
  const cc = normalizeCountryCode(countryCode);
  const digits = phoneE164.replace(/\D/g, '');
  const dial = COUNTRY_PRIMARY_DIAL[cc];
  if (!dial) {
    if (digits.length < 8 || digits.length > 15) {
      throw new BadRequestException('Valid phone number required');
    }
    return;
  }
  if (!digits.startsWith(dial)) {
    throw new BadRequestException(
      `Phone number must match the delivery country (${cc})`,
    );
  }
  if (cc === 'IN' && !/^91[6-9]\d{9}$/.test(digits)) {
    throw new BadRequestException(
      'Enter a valid 10-digit Indian mobile number',
    );
  }
  if ((cc === 'US' || cc === 'CA') && !/^1\d{10}$/.test(digits)) {
    throw new BadRequestException(
      'Enter a valid 10-digit US/Canada mobile number',
    );
  }
  if (cc === 'GB' && !/^44\d{10}$/.test(digits)) {
    throw new BadRequestException('Enter a valid UK mobile number');
  }
  const nationalLen = digits.length - dial.length;
  if (nationalLen < 7 || nationalLen > 12) {
    throw new BadRequestException(
      'Enter a valid mobile number for this country',
    );
  }
}

export function normalizeCheckoutPhoneForCountry(
  phone?: string,
  countryCode?: string,
): string {
  const e164 = normalizeCheckoutPhoneE164(phone);
  if (countryCode) {
    assertPhoneMatchesCountry(e164, countryCode);
  }
  return e164;
}

/** Presentment minor units → charge currency for Razorpay (INR shop settlement). */
export function chargeAmountFromPresentment(params: {
  presentmentMinor: number;
  presentmentCurrency: string;
  chargeCurrency: string;
  fixedRate?: number | null;
}): { chargeMinor: number; fxRateUsed: number | null } {
  const present = params.presentmentCurrency.toUpperCase();
  const charge = params.chargeCurrency.toUpperCase();
  if (present === charge) {
    return { chargeMinor: params.presentmentMinor, fxRateUsed: null };
  }
  if (charge === 'INR' && present !== 'INR') {
    const rate = params.fixedRate;
    if (rate != null && rate > 0) {
      const fx = 1 / rate;
      return {
        chargeMinor: Math.round(params.presentmentMinor * fx),
        fxRateUsed: fx,
      };
    }
    throw new BadRequestException(
      'International checkout requires INR settlement rate configuration for this market',
    );
  }
  return { chargeMinor: params.presentmentMinor, fxRateUsed: null };
}
