import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';

export type ShippingQuoteResult = {
  quoted: boolean;
  fromPin?: string;
  toPin?: string;
  listPaise?: number;
  chargedPaise?: number;
  discountPaise?: number;
  freeShipping: boolean;
  provider?: string;
  message?: string;
};

@Injectable()
export class DelhiveryApiService {
  private readonly logger = new Logger(DelhiveryApiService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  baseUrl() {
    return (
      this.config.get<string>('DELHIVERY_BASE_URL') ||
      'https://staging-express.delhivery.com'
    ).replace(/\/$/, '');
  }

  private token() {
    return this.config.get<string>('DELHIVERY_API_TOKEN')?.trim() || '';
  }

  private isDelhivery() {
    return (
      (this.config.get<string>('SHIPPING_PROVIDER') || 'simulator').toLowerCase() ===
      'delhivery'
    );
  }

  /** True when live Delhivery APIs are in use (not the local simulator). */
  usesLiveDelhivery() {
    return this.isDelhivery();
  }

  /**
   * Staging TEST accounts usually have a single registered ClientWarehouse.
   * When set, pickup_location and charge o_pin ignore per-warehouse DB names/pins.
   */
  envPickupName(): string {
    return this.config.get<string>('DELHIVERY_PICKUP_NAME')?.trim() || '';
  }

  envOriginPin(): string {
    return (this.config.get<string>('DELHIVERY_ORIGIN_PIN') || '')
      .replace(/\D/g, '')
      .slice(0, 6);
  }

  /** True when Delhivery TEST override forces one pickup / origin pin. */
  hasStagingPickupOverride(): boolean {
    return Boolean(this.envPickupName());
  }

  async primaryWarehousePin(): Promise<string> {
    const wh = await this.prisma.warehouse.findFirst({
      where: { isPrimary: true, isActive: true },
      orderBy: { code: 'asc' },
    });
    return wh?.pincode || '691301';
  }

  /**
   * Origin PIN for Delhivery charge / serviceability.
   * Staging override → DELHIVERY_ORIGIN_PIN, else primary WH, else requested WH pin.
   */
  async effectiveFromPin(requestedPin?: string | null): Promise<string> {
    if (this.hasStagingPickupOverride()) {
      const forced = this.envOriginPin();
      if (forced.length === 6) return forced;
      return this.primaryWarehousePin();
    }
    const pin = (requestedPin || '').replace(/\D/g, '').slice(0, 6);
    if (pin.length === 6) return pin;
    return this.primaryWarehousePin();
  }

  /**
   * India checkout: quote Express (E) and Surface (S) via invoice_charges,
   * return the cheapest positive total as paise. Storefront shows one shipping line.
   */
  async fetchDelhiveryChargePaise(params: {
    fromPin: string;
    toPin: string;
    weightG?: number;
  }): Promise<number | null> {
    const token = this.token();
    if (!this.isDelhivery() || !token) return null;

    const oPin = params.fromPin.replace(/\D/g, '').slice(0, 6);
    const dPin = params.toPin.replace(/\D/g, '').slice(0, 6);
    if (oPin.length !== 6 || dPin.length !== 6) return null;

    const cgm = Math.max(100, params.weightG ?? 500);
    const [expressPaise, surfacePaise] = await Promise.all([
      this.fetchInvoiceChargePaise({ oPin, dPin, cgm, md: 'E', token }),
      this.fetchInvoiceChargePaise({ oPin, dPin, cgm, md: 'S', token }),
    ]);

    const positives = [expressPaise, surfacePaise].filter(
      (p): p is number => p != null && p > 0,
    );
    if (positives.length === 0) return null;

    const cheapest = Math.min(...positives);
    this.logger.debug(
      `Delhivery charge o=${oPin} d=${dPin} E=${expressPaise ?? 'n/a'} S=${surfacePaise ?? 'n/a'} → ${cheapest}`,
    );
    return cheapest;
  }

  /** Single-mode invoice_charges call. Staging often returns 0 — treat as null. */
  private async fetchInvoiceChargePaise(params: {
    oPin: string;
    dPin: string;
    cgm: number;
    md: 'E' | 'S';
    token: string;
  }): Promise<number | null> {
    const qs = new URLSearchParams({
      md: params.md,
      cgm: String(params.cgm),
      o_pin: params.oPin,
      d_pin: params.dPin,
      ss: 'Delivered',
      pt: 'Pre-paid',
    });
    const url = `${this.baseUrl()}/api/kinko/v1/invoice/charges/.json?${qs}`;

    try {
      const res = await fetch(url, {
        headers: { Authorization: `Token ${params.token}` },
      });
      const text = await res.text();
      if (!res.ok) {
        this.logger.warn(
          `Delhivery charge API md=${params.md} ${res.status}: ${text.slice(0, 200)}`,
        );
        return null;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        return null;
      }
      // Response is a JSON array — use [0].total_amount
      const row = Array.isArray(parsed)
        ? (parsed[0] as { total_amount?: number | string } | undefined)
        : (parsed as {
            total_amount?: number | string;
            data?: { total_amount?: number | string };
          });
      const raw =
        row?.total_amount ??
        (!Array.isArray(parsed)
          ? (parsed as { data?: { total_amount?: number } }).data?.total_amount
          : undefined);
      const amount = Number(raw);
      if (!Number.isFinite(amount) || amount <= 0) return null;
      return Math.round(amount * 100);
    } catch (e) {
      this.logger.warn(
        `Delhivery charge fetch md=${params.md} failed: ${(e as Error).message}`,
      );
      return null;
    }
  }

  async quote(params: {
    toPin?: string | null;
    afterDiscountPaise: number;
    weightG?: number;
    fromPin?: string | null;
    flatShippingPaise?: number;
    freeShippingMinPaise?: number;
  }): Promise<ShippingQuoteResult> {
    const toPin = (params.toPin || '').replace(/\D/g, '').slice(0, 6);
    if (toPin.length !== 6) {
      return { quoted: false, freeShipping: false, message: 'no_pin' };
    }

    const fromPin = await this.effectiveFromPin(params.fromPin);
    const flat = params.flatShippingPaise ?? 9900;
    const freeMin = params.freeShippingMinPaise ?? 100000;

    let listPaise = await this.fetchDelhiveryChargePaise({
      fromPin,
      toPin,
      weightG: params.weightG,
    });
    if (listPaise == null) listPaise = flat;

    const freeShipping = params.afterDiscountPaise >= freeMin;
    const chargedPaise = freeShipping ? 0 : listPaise;
    const discountPaise = freeShipping ? listPaise : 0;

    return {
      quoted: true,
      fromPin,
      toPin,
      listPaise,
      chargedPaise,
      discountPaise,
      freeShipping,
      provider: listPaise === flat ? 'fallback' : 'delhivery',
      message: freeShipping ? 'Free delivery applied' : undefined,
    };
  }

  async isLaneServiceable(params: {
    toPin: string;
    /** @deprecated Ignored — Delhivery pincode API only needs token + destination pin. */
    fromPin?: string;
  }): Promise<{ serviceable: boolean; remark?: string; provider: string }> {
    const toPin = (params.toPin || '').replace(/\D/g, '').slice(0, 6);
    if (toPin.length !== 6) {
      return { serviceable: false, remark: 'invalid_pin', provider: 'none' };
    }

    const token = this.token();
    if (this.isDelhivery() && token) {
      try {
        // Spec: GET /c/api/pin-codes/json/?filter_codes={pincode}
        // Auth: Authorization: Token <token> — no o_pin / pickup name.
        const url = `${this.baseUrl()}/c/api/pin-codes/json/?filter_codes=${encodeURIComponent(toPin)}`;
        const res = await fetch(url, {
          headers: { Authorization: `Token ${token}` },
        });
        const text = await res.text();
        let json: {
          delivery_codes?: Array<{
            postal_code?:
              | {
                  prepaid?: string;
                  remark?: string;
                }
              | Array<{ remark?: string; prepaid?: string }>;
          }>;
        };
        try {
          json = JSON.parse(text) as typeof json;
        } catch {
          json = {};
        }
        const codes = json.delivery_codes ?? [];
        if (codes.length === 0) {
          return {
            serviceable: false,
            remark: 'not_serviceable',
            provider: 'delhivery',
          };
        }
        const raw = codes[0]?.postal_code;
        const row = Array.isArray(raw) ? raw[0] : raw;
        const remark = String(row?.remark ?? '').trim();
        const prepaid = String(row?.prepaid ?? '').toUpperCase();
        if (/^embargo$/i.test(remark)) {
          return { serviceable: false, remark, provider: 'delhivery' };
        }
        if (prepaid === 'N' || prepaid === 'NO' || prepaid === '0') {
          return {
            serviceable: false,
            remark: 'prepaid_not_available',
            provider: 'delhivery',
          };
        }
        return { serviceable: true, provider: 'delhivery' };
      } catch (e) {
        this.logger.warn(
          `Lane serviceability failed: ${(e as Error).message}`,
        );
      }
    }

    // Simulator / heuristic: assume serviceable domestically
    return { serviceable: true, provider: 'heuristic' };
  }

  async trackAwb(awb: string) {
    const token = this.token();
    if (!token) return null;
    const url = `${this.baseUrl()}/api/v1/packages/json/?waybill=${encodeURIComponent(awb)}`;
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Token ${token}` },
      });
      const text = await res.text();
      if (!res.ok) return null;
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  }
}
