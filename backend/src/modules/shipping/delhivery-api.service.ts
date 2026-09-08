import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';

export type ClientWarehouseInput = {
  name: string;
  phone?: string | null;
  email?: string | null;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  pincode: string;
  country?: string;
  registeredName?: string | null;
  returnSameAsPickup?: boolean;
  returnLine1?: string | null;
  returnPincode?: string | null;
  returnCity?: string | null;
  returnState?: string | null;
};

export type ClientWarehouseSyncResult = {
  pickupName: string;
  action: 'created' | 'updated' | 'exists';
};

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

  registeredBusinessName(): string {
    return (
      this.config.get<string>('DELHIVERY_REGISTERED_NAME')?.trim() ||
      this.config.get<string>('DELHIVERY_CLIENT')?.trim() ||
      'YYEKAH'
    );
  }

  private requireToken(): string {
    const token = this.token();
    if (!this.isDelhivery() || !token) {
      throw new BadRequestException(
        'Delhivery is not connected. Set SHIPPING_PROVIDER=delhivery and DELHIVERY_API_TOKEN.',
      );
    }
    return token;
  }

  private digitsPhone(phone?: string | null, required = true): string {
    const d = (phone || '').replace(/\D/g, '');
    if (d.length >= 10) return d.slice(-10);
    if (required) {
      throw new BadRequestException(
        'Delhivery needs a 10-digit pickup phone on the location.',
      );
    }
    return '9999999999';
  }

  private sanitize(text: string): string {
    return text.replace(/[&#%;\\]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  private extractWarehouseNameFromResponse(text: string): string | null {
    const xmlMatch = text.match(/<name>([^<]+)<\/name>/i);
    if (xmlMatch?.[1]) return xmlMatch[1].trim();
    try {
      const json = JSON.parse(text) as {
        name?: string;
        data?: { name?: string };
      };
      return json.name?.trim() || json.data?.name?.trim() || null;
    } catch {
      return null;
    }
  }

  private extractWarehouseError(text: string): string {
    try {
      const json = JSON.parse(text) as {
        error?: string | string[];
        data?: { message?: string };
      };
      if (Array.isArray(json.error)) return json.error.join('; ');
      if (typeof json.error === 'string' && json.error) return json.error;
      if (json.data?.message) return json.data.message;
    } catch {
      /* fall through */
    }
    const msgMatch = text.match(/<message>([^<]+)<\/message>/i);
    if (msgMatch?.[1]) return msgMatch[1].trim();
    return text.replace(/\s+/g, ' ').slice(0, 300);
  }

  private alreadyExists(errText: string, parsed: { error_code?: number[] }) {
    return (
      /already exists|duplicate/i.test(errText) ||
      (Array.isArray(parsed.error_code) && parsed.error_code.includes(2000))
    );
  }

  private buildCreateBody(
    input: ClientWarehouseInput,
    opts?: { requirePhone?: boolean },
  ) {
    const pickupName = input.name.trim();
    if (!pickupName) {
      throw new BadRequestException('Delhivery pickup name is required.');
    }
    if (pickupName.includes('_')) {
      throw new BadRequestException(
        `Delhivery pickup name "${pickupName}" cannot contain underscores.`,
      );
    }
    const pin = String(input.pincode || '').replace(/\D/g, '').slice(0, 6);
    if (pin.length !== 6) {
      throw new BadRequestException(
        'Delhivery ClientWarehouse needs a 6-digit pincode.',
      );
    }
    const address = this.sanitize(
      [input.line1, input.line2].filter(Boolean).join(', ') || '',
    );
    if (!address) {
      throw new BadRequestException('Pickup address is required.');
    }
    const returnSame = input.returnSameAsPickup !== false;
    const returnAddress = returnSame
      ? address
      : this.sanitize(input.returnLine1 || address);
    const returnPin = returnSame
      ? pin
      : String(input.returnPincode || pin).replace(/\D/g, '').slice(0, 6);
    return {
      pickupName,
      pin,
      body: {
        phone: this.digitsPhone(input.phone, opts?.requirePhone !== false),
        city: this.sanitize(input.city || 'Bengaluru'),
        name: pickupName,
        pin,
        address,
        country: this.sanitize(input.country || 'India') || 'India',
        email: (input.email || 'ops@yyekah.com').trim(),
        registered_name:
          input.registeredName?.trim() || this.registeredBusinessName(),
        return_address: returnAddress,
        return_pin: returnPin,
        return_city: this.sanitize(
          (returnSame ? input.city : input.returnCity) || input.city || 'Bengaluru',
        ),
        return_state: this.sanitize(
          (returnSame ? input.state : input.returnState) ||
            input.state ||
            'Karnataka',
        ),
        return_country: 'India',
      },
    };
  }

  /**
   * Register a ClientWarehouse (create) or push address/pin/phone (edit).
   * Delhivery has no list API — name is the identity and cannot be renamed.
   */
  async registerOrUpdateClientWarehouse(
    input: ClientWarehouseInput,
    opts?: { requirePhone?: boolean },
  ): Promise<ClientWarehouseSyncResult> {
    const token = this.requireToken();
    const { pickupName, pin, body } = this.buildCreateBody(input, opts);
    const headers = {
      Authorization: `Token ${token}`,
      'Content-Type': 'application/json',
    };

    this.logger.log(`Delhivery ClientWarehouse create "${pickupName}" pin=${pin}`);
    const createRes = await fetch(
      `${this.baseUrl()}/api/backend/clientwarehouse/create/`,
      { method: 'POST', headers, body: JSON.stringify(body) },
    );
    const createText = await createRes.text();
    let created: {
      success?: boolean;
      error?: string | string[];
      error_code?: number[];
      data?: { name?: string };
    } = {};
    try {
      created = JSON.parse(createText) as typeof created;
    } catch {
      /* non-JSON */
    }
    const createErr = Array.isArray(created.error)
      ? created.error.join('; ')
      : typeof created.error === 'string'
        ? created.error
        : createText;

    if (
      createRes.ok ||
      createRes.status === 201 ||
      created.success === true
    ) {
      const canonical =
        created.data?.name?.trim() ||
        this.extractWarehouseNameFromResponse(createText) ||
        pickupName;
      this.logger.log(`Delhivery warehouse registered: ${canonical}`);
      return { pickupName: canonical, action: 'created' };
    }

    if (!this.alreadyExists(createErr, created)) {
      throw new BadRequestException(
        `Delhivery warehouse registration failed (${createRes.status}): ${
          createErr || this.extractWarehouseError(createText)
        }`,
      );
    }

    this.logger.log(`Delhivery warehouse exists — updating "${pickupName}"`);
    const editRes = await fetch(
      `${this.baseUrl()}/api/backend/clientwarehouse/edit/`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: pickupName,
          address: body.address,
          pin,
          phone: body.phone,
        }),
      },
    );
    const editText = await editRes.text();
    let edited: { success?: boolean; error?: string | string[] } = {};
    try {
      edited = JSON.parse(editText) as typeof edited;
    } catch {
      /* non-JSON */
    }
    if (editRes.ok || edited.success === true) {
      return { pickupName, action: 'updated' };
    }

    const editErr = Array.isArray(edited.error)
      ? edited.error.join('; ')
      : typeof edited.error === 'string'
        ? edited.error
        : editText;
    this.logger.warn(
      `Delhivery warehouse edit skipped (${editRes.status}): ${editErr.slice(0, 200)}`,
    );
    return { pickupName, action: 'exists' };
  }
}
