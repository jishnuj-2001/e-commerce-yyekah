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
import { resolveReturnAddress } from './delhivery.util';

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

  constructor(private readonly config: ConfigService) {}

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

  private registeredBusinessName(): string {
    return (
      this.config.get<string>('DELHIVERY_REGISTERED_NAME')?.trim() ||
      this.clientName() ||
      'YYEKAH'
    );
  }

  /** Optional staging override — when set, always used as pickup_location.name */
  private envPickupName(): string {
    return this.config.get<string>('DELHIVERY_PICKUP_NAME')?.trim() || '';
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
    const requested = pickupName.trim();
    if (!requested) {
      throw new BadRequestException(
        'Delhivery pickup warehouse name is empty.',
      );
    }
    if (requested.includes('_')) {
      throw new BadRequestException(
        `Delhivery pickup name "${requested}" cannot contain underscores.`,
      );
    }

    const address = this.sanitize(
      [wh.line1, wh.line2].filter(Boolean).join(', ') || 'Address',
    );
    const pin = String(wh.pincode || '').replace(/\D/g, '').slice(0, 6);
    const body = {
      phone: this.digitsPhone(wh.phone),
      city: this.sanitize(wh.city || 'Bengaluru'),
      name: requested,
      pin,
      address,
      country: 'India',
      email: (wh.email || 'ops@yyekah.com').trim(),
      registered_name: this.registeredBusinessName(),
      return_address: address,
      return_pin: pin,
      return_city: this.sanitize(wh.city || 'Bengaluru'),
      return_state: this.sanitize(wh.state || 'Karnataka'),
      return_country: 'India',
    };

    const url = `${this.baseUrl()}/api/backend/clientwarehouse/create/`;
    this.logger.log(`Delhivery ensure warehouse "${requested}" pin=${pin}`);

    const res = await fetch(url, {
      method: 'POST',
      headers: this.authHeaders(true),
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: {
      success?: boolean;
      error?: string | string[];
      error_code?: number[];
      data?: { name?: string; message?: string };
    } = {};
    try {
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      /* non-JSON */
    }
    const errText = Array.isArray(parsed.error)
      ? parsed.error.join('; ')
      : typeof parsed.error === 'string'
        ? parsed.error
        : text;
    const alreadyExists =
      /already exists|duplicate/i.test(errText) ||
      /already exists|duplicate/i.test(text) ||
      (Array.isArray(parsed.error_code) && parsed.error_code.includes(2000));

    if (res.ok || res.status === 201 || parsed.success === true) {
      const canonical =
        parsed.data?.name?.trim() ||
        this.extractWarehouseNameFromResponse(text) ||
        requested;
      this.logger.log(`Delhivery warehouse registered: ${canonical}`);
      return canonical;
    }

    if (alreadyExists) {
      this.logger.log(`Delhivery warehouse already exists: ${requested}`);
      return requested;
    }

    throw new BadRequestException(
      `Delhivery warehouse registration failed (${res.status}): ${errText || this.extractWarehouseError(text)}. ` +
        `Register pickup "${requested}" in Delhivery (or fix address/pin) and retry.`,
    );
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
        input.productDescription || 'Apparel',
      ),
      cod_amount: 0,
      total_amount: total,
      quantity: '1',
      weight: String(weightG),
      shipping_mode: 'Surface',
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

    const labelHtml = await this.fetchOrBuildLabel(awb, input, pickupName);
    // Avoid persisting multi-MB PDF data-URIs; print endpoint rebuilds fresh
    const storedLabel =
      labelHtml.length < 120_000
        ? labelHtml
        : this.buildCode128LabelHtml(input, awb, pickupName, null);

    return {
      externalShipmentId: pkg?.refnum || json.upload_wbn || awb,
      awbCode: awb,
      courierName: 'Delhivery',
      labelHtml: storedLabel,
      status: ShipmentStatus.LABEL_READY,
    };
  }

  /**
   * Official Delhivery packing slip (PDF preferred) or Code-128 HTML label.
   * Called on create and again on each print so S3 PDF links stay fresh.
   */
  async buildPrintableLabel(
    awb: string,
    input: CreateShipmentInput,
    pickupName: string,
  ): Promise<string> {
    return this.fetchOrBuildLabel(awb, input, pickupName);
  }

  private async fetchPackingSlipJson(
    awb: string,
    pdf: 'true' | 'false',
    pdfSize?: '4R' | 'A4',
  ): Promise<{
    packages?: Array<Record<string, unknown>>;
    packages_found?: number;
  } | null> {
    const qs = new URLSearchParams({
      wbns: awb,
      pdf, // must be string "true"/"false" per Delhivery quirks
    });
    if (pdf === 'true' && pdfSize) qs.set('pdf_size', pdfSize);
    const url = `${this.baseUrl()}/api/p/packing_slip?${qs.toString()}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Token ${this.token()}` },
        signal: controller.signal,
      });
      const text = await res.text();
      if (!res.ok) {
        this.logger.warn(
          `Packing slip pdf=${pdf} ${res.status}: ${text.slice(0, 200)}`,
        );
        return null;
      }
      try {
        return JSON.parse(text) as {
          packages?: Array<Record<string, unknown>>;
          packages_found?: number;
        };
      } catch {
        return null;
      }
    } catch (e) {
      this.logger.warn(
        `Packing slip pdf=${pdf} failed: ${(e as Error).message}`,
      );
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchOrBuildLabel(
    awb: string,
    input: CreateShipmentInput,
    pickupName: string,
  ): Promise<string> {
    // Browser print needs HTML + CODE128 (Delhivery packing-slip guidance).
    // Embedded PDFs often make window.print() a silent no-op.
    const jsonPayload = await this.fetchPackingSlipJson(awb, 'false');
    const meta = jsonPayload?.packages?.[0] ?? null;
    return this.buildCode128LabelHtml(input, awb, pickupName, meta);
  }

  private esc(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private strField(pkg: Record<string, unknown> | null | undefined, key: string) {
    const v = pkg?.[key];
    return typeof v === 'string' && v.trim() ? v.trim() : '';
  }

  /** Embed official Delhivery PDF for same-tab / iframe print */
  private buildOfficialPdfPrintHtml(awb: string, base64: string): string {
    const safeAwb = this.esc(awb);
    return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Delhivery ${safeAwb}</title>
<style>
  html,body{margin:0;height:100%;background:#fff}
  .toolbar{font:12px/1.4 system-ui,sans-serif;padding:8px 12px;border-bottom:1px solid #ddd;color:#333}
  embed,iframe{display:block;width:100%;height:calc(100vh - 36px);border:0}
  @media print{.toolbar{display:none} embed,iframe{height:100vh}}
</style></head><body>
<div class="toolbar">Delhivery packing slip · ${safeAwb}</div>
<embed src="data:application/pdf;base64,${base64}" type="application/pdf" width="100%" height="100%"/>
</body></html>`;
  }

  private buildOfficialPdfLinkHtml(awb: string, pdfUrl: string): string {
    const safeAwb = this.esc(awb);
    const safeUrl = this.esc(pdfUrl);
    return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Delhivery ${safeAwb}</title>
<meta http-equiv="refresh" content="0;url=${safeUrl}"/>
<style>body{font:14px system-ui,sans-serif;padding:24px}</style>
</head><body>
<p>Opening official Delhivery packing slip…</p>
<p><a href="${safeUrl}">Open PDF for ${safeAwb}</a></p>
<script>location.href=${JSON.stringify(pdfUrl)};</script>
</body></html>`;
  }

  /**
   * Delhivery-style 4×6 label when PDF is unavailable.
   * CODE128 barcodes per Delhivery packing-slip guidance (encoding 128).
   */
  private buildCode128LabelHtml(
    input: CreateShipmentInput,
    awb: string,
    pickupName: string,
    pkg?: Record<string, unknown> | null,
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
    const returnAddr = [
      wh.line1,
      wh.line2,
      `${wh.city} ${wh.pincode}`,
    ]
      .filter(Boolean)
      .join(', ');
    const weight =
      this.strField(pkg, 'weight') ||
      (input.weightKg != null ? String(input.weightKg) : '');
    const products =
      this.strField(pkg, 'products_desc') ||
      this.strField(pkg, 'product_description') ||
      input.productDescription ||
      'Merchandise';

    const e = (s: string) => this.esc(s);

    return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>Delhivery ${e(awb)}</title>
<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
<style>
  @page{size:4in 6in;margin:0}
  *{box-sizing:border-box}
  body{margin:0;padding:8px;font-family:Calibri,Arial,sans-serif;color:#111;background:#fff}
  .label{width:4in;min-height:5.6in;border:2px solid #111;padding:8px 10px;display:flex;flex-direction:column;gap:6px}
  .row{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
  .brand{font-size:14px;font-weight:800;letter-spacing:.06em;text-transform:uppercase}
  .pt{font-size:12px;font-weight:700;border:1.5px solid #111;padding:2px 8px}
  .sort{font-size:28px;font-weight:800;letter-spacing:.04em;line-height:1.1;text-align:center;padding:4px 0;border-top:1px solid #111;border-bottom:1px solid #111}
  .awb-num{font-size:16px;font-weight:700;letter-spacing:.05em;text-align:center}
  .bc{text-align:center} .bc svg{max-width:100%;height:auto}
  .sec{font-size:11px;line-height:1.35}
  .sec strong{display:block;font-size:9px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:2px}
  .muted{color:#444;font-size:10px}
  .hr{border:0;border-top:1px dashed #111;margin:2px 0}
  @media print{body{padding:0} .label{border-width:1.5px}}
</style></head><body>
<div class="label">
  <div class="row">
    <div class="brand">Delhivery</div>
    <div class="pt">${e(payType)}</div>
  </div>
  ${sort ? `<div class="sort">${e(sort)}</div>` : ''}
  <div class="bc"><svg id="bc-awb"></svg></div>
  <div class="awb-num">${e(awb)}</div>
  <hr class="hr"/>
  <div class="sec">
    <strong>Ship to</strong>
    ${e(consignee)}<br/>
    ${e(addrLine)}<br/>
    ${e(cityLine)}<br/>
    Ph ${e(phone)}
  </div>
  <hr class="hr"/>
  <div class="sec muted">
    <strong>Return / pickup</strong>
    ${e(pickupName)}<br/>
    ${e(returnAddr)}
  </div>
  <hr class="hr"/>
  <div class="row sec">
    <div>
      <strong>Order</strong>
      ${e(oid)}
    </div>
    <div class="muted" style="text-align:right">
      ${weight ? `Wt ${e(weight)} kg<br/>` : ''}
      ${e(products).slice(0, 48)}
    </div>
  </div>
  <div class="bc"><svg id="bc-oid"></svg></div>
</div>
<script>
(function(){
  var awb=${JSON.stringify(awb)};
  var oid=${JSON.stringify(oid)};
  function draw(){
    if(!window.JsBarcode) return;
    try{
      JsBarcode("#bc-awb", awb, {format:"CODE128", width:1.6, height:52, displayValue:false, margin:0});
      JsBarcode("#bc-oid", oid, {format:"CODE128", width:1.2, height:36, displayValue:true, fontSize:11, margin:0, textMargin:2});
    }catch(e){}
  }
  if(window.JsBarcode){ draw(); }
  else {
    var t=setInterval(function(){
      if(window.JsBarcode){ clearInterval(t); draw(); }
    }, 50);
    setTimeout(function(){ clearInterval(t); }, 2500);
  }
})();
</script>
</body></html>`;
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
