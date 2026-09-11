import {
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ShipmentStatus } from '@prisma/client';
import type {
  CreateShipmentInput,
  ProviderPickupResult,
  ProviderShipmentResult,
  ShippingProvider,
} from './shipping.provider';
import { DelhiveryApiService } from './delhivery-api.service';
import { resolveReturnAddress } from './delhivery.util';
import { formatFacilityAddress, type LabelPaper } from './brand-print';
import {
  formatWeightLabel,
  packageTypeLabel,
} from './package-types';
import {
  buildDelhiveryStyleLabelHtml,
  shipmentLabelExtras,
} from './waybill-label';

type DelhiveryCreateResponse = {
  success?: boolean | number | string;
  rmk?: string;
  remark?: string;
  error?: string | boolean;
  packages?: Array<{
    waybill?: string;
    wbn?: string;
    refnum?: string;
    status?: string;
    remarks?: string[] | string;
    sort_code?: string;
  }>;
  cash_pickups?: unknown[];
  package_count?: number;
  upload_wbn?: string;
};

@Injectable()
export class DelhiveryProvider implements ShippingProvider {
  readonly name = 'delhivery';
  private readonly logger = new Logger(DelhiveryProvider.name);

  constructor(
    private readonly config: ConfigService,
    private readonly delhiveryApi: DelhiveryApiService,
  ) {}

  private baseUrl() {
    return (
      this.config.get<string>('DELHIVERY_BASE_URL') ||
      'https://staging-express.delhivery.com'
    ).replace(/\/$/, '');
  }

  private token() {
    const t = this.config.get<string>('DELHIVERY_API_TOKEN')?.trim();
    if (!t) {
      throw new BadRequestException(
        'DELHIVERY_API_TOKEN is not set — paste the staging (or prod) token into backend/.env',
      );
    }
    return t;
  }

  private clientName() {
    // Exact Delhivery-registered client name (case-sensitive).
    // Wrong value → "shipment list contains no data".
    return this.config.get<string>('DELHIVERY_CLIENT')?.trim() || '';
  }

  /** Optional staging override — when set, always used as pickup_location.name */
  private envPickupName(): string {
    return this.config.get<string>('DELHIVERY_PICKUP_NAME')?.trim() || '';
  }

  private authHeaders(json = false): HeadersInit {
    const headers: Record<string, string> = {
      Authorization: `Token ${this.token()}`,
    };
    if (json) headers['Content-Type'] = 'application/json';
    else headers['Content-Type'] = 'application/x-www-form-urlencoded';
    return headers;
  }

  private digitsPhone(phone?: string | null): string {
    const d = (phone || '').replace(/\D/g, '');
    if (d.length >= 10) return d.slice(-10);
    return '9999999999';
  }

  private sanitize(text: string): string {
    return text.replace(/[&#%;\\]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  private autoCreateWarehouse() {
    const v = (
      this.config.get<string>('DELHIVERY_AUTO_CREATE_WAREHOUSE') || 'false'
    ).toLowerCase();
    return v === 'true' || v === '1' || v === 'yes';
  }

  /** Optional — only when DELHIVERY_AUTO_CREATE_WAREHOUSE=true */
  private async ensureClientWarehouse(
    pickupName: string,
    wh: CreateShipmentInput['warehouseAddress'],
  ): Promise<string> {
    const result = await this.delhiveryApi.registerOrUpdateClientWarehouse(
      {
        name: pickupName,
        phone: wh.phone,
        email: wh.email,
        line1: wh.line1,
        line2: wh.line2,
        city: wh.city,
        state: wh.state,
        pincode: wh.pincode,
        registeredName: wh.registeredName,
        returnSameAsPickup: wh.returnSameAsPickup,
        returnLine1: wh.returnLine1,
        returnPincode: wh.returnPincode,
        returnCity: wh.returnCity,
        returnState: wh.returnState,
      },
      { requirePhone: false },
    );
    return result.pickupName;
  }

  async createShipment(
    input: CreateShipmentInput,
  ): Promise<ProviderShipmentResult> {
    const envPickup = this.envPickupName();
    // Staging TEST: always use DELHIVERY_PICKUP_NAME — never DB warehouse names.
    let pickupName = (envPickup || input.pickupName).trim();
    // Do not auto-create/overwrite when env pickup is set (facility already exists
    // on the TEST client; posting per-WH addresses breaks the single registered WH).
    if (this.autoCreateWarehouse() && !envPickup) {
      pickupName = await this.ensureClientWarehouse(
        pickupName,
        input.warehouseAddress,
      );
    } else if (envPickup) {
      this.logger.log(
        `Delhivery staging pickup override → "${pickupName}" (ignoring warehouse DB name)`,
      );
    }

    const ship = input.shipping;
    const wh = input.warehouseAddress;
    const ret = resolveReturnAddress({
      shiprocketPickupName: pickupName,
      line1: wh.line1,
      line2: wh.line2,
      city: wh.city,
      state: wh.state,
      pincode: wh.pincode,
      country: 'India',
      returnSameAsPickup: wh.returnSameAsPickup ?? true,
      returnLine1: wh.returnLine1,
      returnPincode: wh.returnPincode,
      returnCity: wh.returnCity,
      returnState: wh.returnState,
    });
    const weightG = Math.max(100, Math.round((input.weightKg ?? 0.5) * 1000));
    const total = Math.max(1, Math.round(input.totalAmountInr ?? 1));
    const client = this.clientName();
    const shipment: Record<string, unknown> = {
      name: this.sanitize(ship.name || 'Customer'),
      add: this.sanitize(
        [ship.line1, ship.line2].filter(Boolean).join(', '),
      ),
      pin: ship.pincode,
      city: this.sanitize(ship.city || ''),
      state: this.sanitize(ship.state || ''),
      country: 'India',
      phone: this.digitsPhone(ship.phone),
      order: input.orderNumber,
      payment_mode: 'Prepaid',
      products_desc: this.sanitize(
        input.productDescription || 'Clothing',
      ),
      cod_amount: 0,
      total_amount: total,
      quantity: '1',
      weight: String(weightG),
      shipping_mode: input.shippingMode === 'Express' ? 'Express' : 'Surface',
      plastic_packaging: Boolean(input.plasticPackaging),
      return_name: this.sanitize(pickupName),
      return_add: this.sanitize(
        [ret.line1, ret.line2].filter(Boolean).join(', '),
      ),
      return_city: this.sanitize(ret.city || ''),
      return_state: this.sanitize(ret.state || ''),
      return_pin: ret.pincode,
      return_phone: this.digitsPhone(wh.phone),
      return_country: 'India',
    };
    if (input.lengthCm != null) shipment.shipment_length = Number(input.lengthCm);
    if (input.widthCm != null) shipment.shipment_width = Number(input.widthCm);
    if (input.heightCm != null) shipment.shipment_height = Number(input.heightCm);
    // Client name is required and must match Delhivery registration exactly.
    if (client) shipment.client = client;

    const payload = {
      shipments: [shipment],
      pickup_location: {
        name: pickupName,
      },
    };

    const body = `format=json&data=${encodeURIComponent(JSON.stringify(payload))}`;
    const url = `${this.baseUrl()}/api/cmu/create.json`;
    this.logger.log(`Delhivery create ${input.orderNumber} @ ${url}`);

    const res = await fetch(url, {
      method: 'POST',
      headers: this.authHeaders(false),
      body,
    });
    const text = await res.text();
    let json: DelhiveryCreateResponse;
    try {
      json = JSON.parse(text) as DelhiveryCreateResponse;
    } catch {
      this.logger.error(`Delhivery create non-JSON: ${text.slice(0, 400)}`);
      throw new BadRequestException(
        `Delhivery create failed (${res.status}): invalid response`,
      );
    }

    const ok =
      json.success === true ||
      json.success === 1 ||
      json.success === 'true' ||
      (Array.isArray(json.packages) &&
        json.packages.some((p) => (p.waybill || p.wbn) && p.status !== 'Fail'));

    const pkg = json.packages?.[0];
    const awb = (pkg?.waybill || pkg?.wbn || '').trim();
    if (!ok || !awb) {
      const remark =
        json.rmk ||
        json.remark ||
        (typeof json.error === 'string' ? json.error : null) ||
        (Array.isArray(pkg?.remarks) ? pkg.remarks.join('; ') : pkg?.remarks) ||
        text.slice(0, 300);
      this.logger.error(
        `Delhivery create failed for ${input.orderNumber}: ${text.slice(0, 500)}`,
      );
      if (/ClientWarehouse|pickup location/i.test(String(remark))) {
        throw new BadRequestException(
          `Delhivery pickup "${pickupName}" is not registered. Set Console → Warehouses → Delhivery pickup location name to the exact Delhivery One facility name (e.g. Test Warehouse).`,
        );
      }
      if (/shipment list contains no data/i.test(String(remark))) {
        throw new BadRequestException(
          `Delhivery rejected client name "${client || '(empty)'}". Set DELHIVERY_CLIENT to the exact registered client name (case-sensitive).`,
        );
      }
      if (/insufficient|wallet|recharge|minimum balance/i.test(String(remark))) {
        throw new BadRequestException(
          `Delhivery wallet needs a top-up (min ₹500 in CL panel) before waybills can be created. ${remark}`,
        );
      }
      throw new BadRequestException(`Delhivery create failed: ${remark}`);
    }

    const labelHtml = this.buildCode128LabelHtml(input, awb, pickupName, null);

    return {
      externalShipmentId: pkg?.refnum || json.upload_wbn || awb,
      awbCode: awb,
      courierName: 'Delhivery',
      labelHtml,
      status: ShipmentStatus.LABEL_READY,
    };
  }

  /** Merchant HTML slip — A4 by default; 4×6 for the label printer. */
  localLabelHtml(
    awb: string,
    input: CreateShipmentInput,
    pickupName: string,
    paper?: LabelPaper,
  ): string {
    return this.buildCode128LabelHtml(input, awb, pickupName, null, paper);
  }

  private strField(pkg: Record<string, unknown> | null | undefined, key: string) {
    const v = pkg?.[key];
    return typeof v === 'string' && v.trim() ? v.trim() : '';
  }

  /**
   * Merchant packing slip (A4 / 4×6).
   * CODE128 barcodes per Delhivery packing-slip guidance (encoding 128).
   */
  private buildCode128LabelHtml(
    input: CreateShipmentInput,
    awb: string,
    pickupName: string,
    pkg?: Record<string, unknown> | null,
    paper?: LabelPaper,
  ): string {
    const ship = input.shipping;
    const wh = input.warehouseAddress;
    const sort =
      this.strField(pkg, 'sort_code') ||
      this.strField(pkg, 'sortcode') ||
      this.strField(pkg, 'sorting_code');
    const payType =
      this.strField(pkg, 'pt') ||
      this.strField(pkg, 'payment_mode') ||
      'Pre-paid';
    const oid =
      this.strField(pkg, 'oid') ||
      this.strField(pkg, 'order') ||
      input.orderNumber;
    const consignee =
      this.strField(pkg, 'name') ||
      this.strField(pkg, 'consignee_name') ||
      ship.name;
    const destPin =
      this.strField(pkg, 'pin') ||
      this.strField(pkg, 'destination') ||
      ship.pincode;
    const phone =
      this.strField(pkg, 'phone') ||
      this.strField(pkg, 'mobile') ||
      this.digitsPhone(ship.phone);
    const addrLine =
      this.strField(pkg, 'address') ||
      [ship.line1, ship.line2].filter(Boolean).join(', ');
    const cityLine = [ship.city, ship.state, destPin].filter(Boolean).join(', ');
    const returnAddr = formatFacilityAddress({
      shiprocketPickupName: pickupName,
      line1: wh.line1,
      line2: wh.line2,
      city: wh.city,
      state: wh.state,
      pincode: wh.pincode,
      country: 'India',
      phone: wh.phone,
      email: wh.email,
      contactPersonName: wh.contactPersonName,
      registeredName: wh.registeredName,
      returnSameAsPickup: wh.returnSameAsPickup ?? true,
      returnLine1: wh.returnLine1,
      returnPincode: wh.returnPincode,
      returnCity: wh.returnCity,
      returnState: wh.returnState,
    });
    const mode = input.shippingMode === 'Express' ? 'Express' : 'Surface';
    const weight = formatWeightLabel(
      input.weightKg != null ? Math.round(input.weightKg * 1000) : null,
      input.weightKg,
    );
    const products =
      this.strField(pkg, 'products_desc') ||
      this.strField(pkg, 'product_description') ||
      input.productDescription ||
      'Clothing';

    return buildDelhiveryStyleLabelHtml({
      awb,
      orderNumber: oid,
      payType,
      sortCode: sort || undefined,
      consignee,
      addrLine,
      cityLine,
      phone,
      pickupName,
      returnAddr,
      weight: weight || undefined,
      products,
      paper,
      ...shipmentLabelExtras({
        ...input,
        service: `Delhivery ${mode}`,
        boxType: packageTypeLabel(input.packageType, input.packageTypeCustom),
        qrPayload: input.qrPayload,
      }),
    });
  }

  async schedulePickup(params: {
    externalShipmentId: string;
    awbCode: string;
    pickupName: string;
    expectedPackageCount?: number;
  }): Promise<ProviderPickupResult> {
    void params.externalShipmentId;
    const now = new Date();
    const pickupDate = now.toISOString().slice(0, 10);
    // Next half-hour window (hh:mm:ss)
    const later = new Date(now.getTime() + 30 * 60 * 1000);
    const pickupTime = later.toTimeString().slice(0, 8);

    const url = `${this.baseUrl()}/fm/request/new/`;
    const pickupLocation = params.pickupName.trim();
    const body = {
      pickup_time: pickupTime,
      pickup_date: pickupDate,
      pickup_location: pickupLocation,
      expected_package_count: params.expectedPackageCount ?? 1,
    };

    this.logger.log(
      `Delhivery pickup ${params.awbCode} @ ${pickupLocation}`,
    );

    const res = await fetch(url, {
      method: 'POST',
      headers: this.authHeaders(true),
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json: {
      pickup_id?: number | string;
      error?: string;
      pickup_location?: string;
      detail?: string;
    };
    try {
      json = JSON.parse(text) as typeof json;
    } catch {
      throw new BadRequestException(
        `Delhivery pickup failed (${res.status}): ${text.slice(0, 300)}`,
      );
    }

    if (!res.ok || json.error || json.pickup_location?.includes('Invalid')) {
      throw new BadRequestException(
        `Delhivery pickup failed: ${
          json.error || json.pickup_location || json.detail || text.slice(0, 300)
        }`,
      );
    }

    return {
      pickupScheduledAt: now,
      pickupId: json.pickup_id != null ? String(json.pickup_id) : undefined,
    };
  }

  /**
   * Cancel shipment before dispatch — POST /api/p/edit with cancellation:"true".
   * Also used when ops cancels a scheduled pickup (no dedicated cancel-PUR API).
   */
  async cancelShipment(params: { awbCode: string }) {
    const url = `${this.baseUrl()}/api/p/edit`;
    const body = {
      waybill: params.awbCode,
      cancellation: 'true',
    };
    this.logger.log(`Delhivery cancel ${params.awbCode}`);
    const res = await fetch(url, {
      method: 'POST',
      headers: this.authHeaders(true),
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json: { status?: boolean | string; remark?: string; error?: string };
    try {
      json = JSON.parse(text) as typeof json;
    } catch {
      throw new BadRequestException(
        `Delhivery cancel failed (${res.status}): ${text.slice(0, 300)}`,
      );
    }
    if (!res.ok || json.error) {
      throw new BadRequestException(
        `Delhivery cancel failed: ${json.error || json.remark || text.slice(0, 300)}`,
      );
    }
    return { cancelled: true };
  }

  /** Reverse pickup (RVP) — payment_mode Pickup; optional RVP QC 3.0. */
  async createReverseShipment(
    input: import('./shipping.provider').CreateReverseShipmentInput,
  ): Promise<ProviderShipmentResult> {
    const client = this.clientName();
    const wh = input.warehouseAddress;
    const cust = input.customer;
    const shipment: Record<string, unknown> = {
      name: cust.name,
      add: cust.line1,
      add2: cust.line2 || '',
      city: cust.city,
      state: cust.state,
      pin: cust.pincode,
      phone: cust.phone || '',
      payment_mode: 'Pickup',
      order: `${input.orderNumber}-RVP`,
      shipping_mode: 'Surface',
      weight: input.weightKg ?? 0.5,
      products_desc: input.productDescription || 'Return',
      total_amount: input.totalAmountInr ?? 0,
      // Destination warehouse name for return-to
      return_name: input.warehousePickupName,
      return_add: wh.line1,
      return_city: wh.city,
      return_state: wh.state,
      return_pin: wh.pincode,
      return_phone: wh.phone || '',
    };
    if (input.qc?.questions?.length) {
      shipment.qc_type = 'param';
      shipment.custom_qc = {
        items: [
          {
            images: [],
            descr: input.productDescription || 'Return item',
            questions: input.qc.questions.map((q) => ({
              question: q.question,
              expected: q.expected ?? '',
              values: q.values ?? [],
              type: q.type ?? 'varchar',
              required: q.required ?? true,
            })),
          },
        ],
      };
    }
    if (client) shipment.client = client;

    const url = `${this.baseUrl()}/api/cmu/create.json`;
    const form = new URLSearchParams();
    form.set('format', 'json');
    form.set('data', JSON.stringify({ shipments: [shipment] }));

    this.logger.log(`Delhivery RVP create ${input.orderNumber}`);
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        ...this.authHeaders(false),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });
    const text = await res.text();
    let json: {
      success?: boolean;
      packages?: Array<Record<string, unknown>>;
      rmk?: string;
      error?: string;
    };
    try {
      json = JSON.parse(text) as typeof json;
    } catch {
      throw new BadRequestException(
        `Delhivery RVP failed (${res.status}): ${text.slice(0, 300)}`,
      );
    }
    const pkg = json.packages?.[0];
    const awb =
      this.strField(pkg, 'waybill') ||
      this.strField(pkg, 'wbn') ||
      '';
    if (!res.ok || !json.success || !awb) {
      throw new BadRequestException(
        `Delhivery RVP failed: ${
          json.error ||
          json.rmk ||
          this.strField(pkg, 'remarks') ||
          text.slice(0, 300)
        }`,
      );
    }
    const externalShipmentId =
      this.strField(pkg, 'refnum') ||
      this.strField(pkg, 'order_id') ||
      awb;
    return {
      externalShipmentId,
      awbCode: awb,
      courierName: 'Delhivery',
      labelHtml: `<html><body><p>RVP AWB ${awb}</p></body></html>`,
      status: ShipmentStatus.LABEL_READY,
    };
  }
}
