import { existsSync } from 'fs';
import { join } from 'path';
import PDFDocument from 'pdfkit';
import { brandLogoImgSrc } from '../shipping/brand-print';

type InvoiceLine = {
  productName: string;
  size: string;
  quantity: number;
  unitPaise: number;
  hsnCode?: string | null;
  gstRateBps?: number | null;
};

type InvoiceOrder = {
  orderNumber: string;
  taxInvoiceNumber?: string | null;
  email: string;
  phone: string | null;
  status: string;
  paymentMethod: string | null;
  razorpayPaymentId: string | null;
  paidAt: Date | null;
  createdAt: Date;
  subtotalPaise: number;
  shippingListPaise?: number;
  shippingPaise: number;
  shippingDiscountPaise?: number;
  discountPaise: number;
  totalPaise: number;
  couponCode: string | null;
  shippingName: string | null;
  shippingLine1: string | null;
  shippingLine2: string | null;
  shippingCity: string | null;
  shippingState: string | null;
  shippingPincode: string | null;
  items: InvoiceLine[];
};

type StoreBits = {
  gstin?: string | null;
  supportEmail?: string | null;
  supportPhone?: string | null;
  legalEntityName?: string | null;
  registeredAddress?: string | null;
  pan?: string | null;
};

const INK = '#0A0A0A';
const TERRACOTTA = '#0A0A0A';
const MUTED = '#525252';
const LINE = '#E5E5E5';
const CREAM = '#F5F5F5';

/** Demo / staging placeholders until real legal details are set in Console → Settings. */
const TEST_SELLER = {
  name: 'YYEKAH (Test)',
  address:
    'Plot 12, 100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038',
  gstin: '29AAAAA0000A1Z5',
  pan: 'AAAAA0000A',
  state: 'Karnataka',
  stateCode: '29',
  email: 'hello@yyekah.com',
};

export const DEFAULT_HSN = '6109';

const STATE_CODES: Record<string, string> = {
  'andaman and nicobar islands': '35',
  'andhra pradesh': '37',
  'arunachal pradesh': '12',
  assam: '18',
  bihar: '10',
  chandigarh: '04',
  chhattisgarh: '22',
  delhi: '07',
  goa: '30',
  gujarat: '24',
  haryana: '06',
  'himachal pradesh': '02',
  'jammu and kashmir': '01',
  jharkhand: '20',
  karnataka: '29',
  kerala: '32',
  ladakh: '38',
  lakshadweep: '31',
  'madhya pradesh': '23',
  maharashtra: '27',
  manipur: '14',
  meghalaya: '17',
  mizoram: '15',
  nagaland: '13',
  odisha: '21',
  puducherry: '34',
  punjab: '03',
  rajasthan: '08',
  sikkim: '11',
  'tamil nadu': '33',
  telangana: '36',
  tripura: '16',
  'uttar pradesh': '09',
  uttarakhand: '05',
  'west bengal': '19',
};

function assetPath(...parts: string[]) {
  const candidates = [
    join(__dirname, '..', '..', 'assets', ...parts),
    join(__dirname, '..', '..', '..', 'assets', ...parts),
    join(process.cwd(), 'dist', 'assets', ...parts),
    join(process.cwd(), 'src', 'assets', ...parts),
  ];
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}

/** Money is stored as integer paise; display always shows exact ₹ with 2 decimals. */
function inr(paise: number) {
  return `₹ ${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function twoDigitWords(n: number) {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${TENS[t]}${o ? ` ${ONES[o]}` : ''}`;
}

function indianNumberWords(n: number): string {
  if (n <= 0) return '';
  const crore = Math.floor(n / 1_00_00_000);
  n %= 1_00_00_000;
  const lakh = Math.floor(n / 1_00_000);
  n %= 1_00_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (crore) parts.push(`${indianNumberWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigitWords(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigitWords(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (rest) parts.push(twoDigitWords(rest));
  return parts.join(' ');
}

/** GST Rule 46 — invoice value in words. */
export function amountInWords(paise: number) {
  const safe = Math.max(0, Math.floor(paise));
  const rupees = Math.floor(safe / 100);
  const p = safe % 100;
  const r = indianNumberWords(rupees) || 'Zero';
  if (!p) return `INR ${r} Only`;
  return `INR ${r} and ${twoDigitWords(p)} Paise Only`;
}

export type GstSlice = {
  inclusive: number;
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
  bps: number;
};

function sliceInclusive(
  inclusive: number,
  bps: number,
  interState: boolean,
): GstSlice {
  const rate = Math.max(0, Math.floor(bps) || 0);
  const cap = Math.max(0, Math.floor(inclusive) || 0);
  const denom = 10000 + rate;
  const taxable = Math.round((cap * 10000) / denom);
  const tax = cap - taxable;
  if (interState) {
    return { inclusive: cap, taxable, tax, cgst: 0, sgst: 0, igst: tax, bps: rate };
  }
  const half = Math.floor(tax / 2);
  return {
    inclusive: cap,
    taxable,
    tax,
    cgst: half,
    sgst: tax - half,
    igst: 0,
    bps: rate,
  };
}

function paymentLabel(method: string | null) {
  if (!method) return 'Prepaid';
  const m = method.toLowerCase();
  if (m === 'mock') return 'Test payment';
  if (m === 'razorpay') return 'Razorpay';
  return method.charAt(0).toUpperCase() + method.slice(1);
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function stateCode(state: string | null | undefined) {
  if (!state?.trim()) return '';
  return STATE_CODES[state.trim().toLowerCase()] || '';
}

export function invoiceDownloadFilename(
  orderNumber: string,
  paper?: 'a4' | 'thermal',
): string {
  const safe =
    orderNumber.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') ||
    'order';
  return paper === 'thermal'
    ? `YYEKAH-${safe}-Invoice-Thermal.pdf`
    : `YYEKAH-${safe}-Invoice.pdf`;
}

export function invoicePrintTitle(
  orderNumber: string,
  paper?: 'a4' | 'thermal',
): string {
  return invoiceDownloadFilename(orderNumber, paper).replace(/\.pdf$/i, '');
}

/** Short FY-safe invoice no. (≤16 chars). Prefer allocated sequential when provided. */
export function invoiceNumber(orderNumber: string, allocated?: string | null) {
  if (allocated?.trim()) return allocated.trim().slice(0, 16);
  const cleaned = orderNumber.replace(/[^A-Za-z0-9-]/g, '');
  const parts = cleaned.split('-').filter(Boolean);
  const tail = parts[parts.length - 1] || 'X';
  const datePart = parts.find((p) => /^\d{8}$/.test(p));
  const yy = datePart
    ? datePart.slice(2, 4)
    : String(new Date().getFullYear()).slice(2);
  const mmdd = datePart ? datePart.slice(4, 8) : '0000';
  return `Y/${yy}${mmdd}/${tail}`.slice(0, 16);
}

/** Indian FY label e.g. 2526 for Apr 2025–Mar 2026 */
export function indianFyLabel(d = new Date()) {
  const y = d.getFullYear();
  const m = d.getMonth(); // 0-based
  const start = m >= 3 ? y : y - 1;
  const a = String(start).slice(2);
  const b = String(start + 1).slice(2);
  return `${a}${b}`;
}

export function formatSequentialInvoice(seq: number, d = new Date()) {
  const fy = indianFyLabel(d);
  const n = String(Math.max(1, seq)).padStart(5, '0');
  return `Y/${fy}/${n}`.slice(0, 16);
}

export function sellerStateFromStore(store: StoreBits) {
  const gstin = store.gstin?.trim() || '';
  const codeFromGstin = /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : '';
  if (codeFromGstin) {
    const entry = Object.entries(STATE_CODES).find(
      ([, code]) => code === codeFromGstin,
    );
    if (entry) {
      const name = entry[0]
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      return { state: name, stateCode: codeFromGstin };
    }
    return { state: TEST_SELLER.state, stateCode: codeFromGstin };
  }
  const address = store.registeredAddress?.trim() || '';
  for (const [name, code] of Object.entries(STATE_CODES)) {
    if (address.toLowerCase().includes(name)) {
      const label = name
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      return { state: label, stateCode: code };
    }
  }
  return { state: TEST_SELLER.state, stateCode: TEST_SELLER.stateCode };
}

function sellerBlock(store: StoreBits) {
  const derived = sellerStateFromStore(store);
  return {
    name: store.legalEntityName?.trim() || TEST_SELLER.name,
    address: store.registeredAddress?.trim() || TEST_SELLER.address,
    gstin: store.gstin?.trim() || TEST_SELLER.gstin,
    pan: store.pan?.trim() || TEST_SELLER.pan,
    email: store.supportEmail?.trim() || TEST_SELLER.email,
    phone: store.supportPhone?.trim() || '',
    state: derived.state,
    stateCode: derived.stateCode,
  };
}

export function taxBreakup(
  items: InvoiceLine[],
  discountPaise: number,
  shippingPaise: number,
  interState: boolean,
  opts?: { defaultGstRateBps?: number; freightGstRateBps?: number },
) {
  const defaultBps = opts?.defaultGstRateBps ?? 500;
  const freightBps = opts?.freightGstRateBps ?? 1800;
  const gross = items.reduce((s, i) => s + i.unitPaise * i.quantity, 0);

  const itemSlices: GstSlice[] = items.map((item) => {
    const amount = item.unitPaise * item.quantity;
    const share = gross > 0 ? amount / gross : 0;
    const netInclusive = Math.max(
      0,
      Math.round(amount - discountPaise * share),
    );
    return sliceInclusive(
      netInclusive,
      item.gstRateBps ?? defaultBps,
      interState,
    );
  });

  const shipping =
    shippingPaise > 0
      ? sliceInclusive(shippingPaise, freightBps, interState)
      : null;

  const slices = shipping ? [...itemSlices, shipping] : itemSlices;
  return {
    taxable: slices.reduce((s, x) => s + x.taxable, 0),
    cgst: slices.reduce((s, x) => s + x.cgst, 0),
    sgst: slices.reduce((s, x) => s + x.sgst, 0),
    igst: slices.reduce((s, x) => s + x.igst, 0),
    itemSlices,
    shipping,
  };
}

function formatDate(d: Date) {
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(d: Date) {
  return d.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function placeOfSupply(order: InvoiceOrder) {
  const name = order.shippingState?.trim() || 'Karnataka';
  const code = stateCode(name) || '29';
  return { name, code };
}

/** Kept for email / legacy HTML previews. */
export function renderInvoiceHtml(
  order: InvoiceOrder,
  store: StoreBits,
  gstOpts?: { defaultGstRateBps?: number; freightGstRateBps?: number },
  paper: 'a4' | 'thermal' = 'a4',
): string {
  const seller = sellerBlock(store);
  const pos = placeOfSupply(order);
  const interState = pos.code !== seller.stateCode;
  const billTo = [
    order.shippingName,
    order.shippingLine1,
    order.shippingLine2,
    [order.shippingCity, order.shippingState, order.shippingPincode]
      .filter(Boolean)
      .join(', '),
    order.shippingState
      ? `State: ${order.shippingState}${stateCode(order.shippingState) ? ` (${stateCode(order.shippingState)})` : ''}`
      : '',
  ]
    .filter(Boolean)
    .join('<br/>');

  const tax = taxBreakup(
    order.items,
    order.discountPaise,
    order.shippingPaise,
    interState,
    gstOpts,
  );
  const invoiceNo = invoiceNumber(order.orderNumber, order.taxInvoiceNumber);
  const invoiceDate = formatDate(order.paidAt || order.createdAt);
  const paidOn = formatDateTime(order.paidAt || order.createdAt);
  const demoLegal = !store.gstin?.trim();
  const logoSrc = brandLogoImgSrc();
  const taxRows = interState
    ? `<div class="row"><span>IGST</span><span>${inr(tax.igst)}</span></div>`
    : `<div class="row"><span>CGST</span><span>${inr(tax.cgst)}</span></div>
    <div class="row"><span>SGST</span><span>${inr(tax.sgst)}</span></div>`;

  if (paper === 'thermal') {
    const itemBlocks = order.items
      .map((i, idx) => {
        const hsn = i.hsnCode?.trim() || DEFAULT_HSN;
        const slice = tax.itemSlices[idx];
        const gstPct = ((slice?.bps ?? i.gstRateBps ?? 500) / 100).toFixed(1);
        return `<div class="item">
          <div class="item-name">${idx + 1}. ${escapeHtml(i.productName)}</div>
          <div class="meta">HSN ${escapeHtml(hsn)} · ${escapeHtml(i.size)} · ×${i.quantity} · GST ${gstPct}%</div>
          <div class="item-amt">${inr(slice?.inclusive ?? i.unitPaise * i.quantity)}</div>
        </div>`;
      })
      .join('');
    const shipBlock = tax.shipping
      ? `<div class="item">
          <div class="item-name">Delivery charges</div>
          <div class="meta">SAC 996812 · GST ${(tax.shipping.bps / 100).toFixed(1)}%</div>
          <div class="item-amt">${inr(tax.shipping.inclusive)}</div>
        </div>`
      : '';
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<title>${escapeHtml(invoicePrintTitle(order.orderNumber, 'thermal'))}</title>
<style>
  :root{--ink:${INK};--muted:${MUTED};--line:${LINE}}
  @page{size:80mm auto;margin:3mm}
  html,body{width:80mm;margin:0}
  body{font-family:"Segoe UI",system-ui,sans-serif;color:var(--ink);padding:3mm;background:#fff}
  @media print{body{padding:0} *{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
  .logo{height:28px;width:auto;max-width:54mm;object-fit:contain;display:block;margin:0 auto 6px}
  .center{text-align:center}
  .tag{font-size:8px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin:0 0 8px}
  .seller{font-size:9px;line-height:1.4;color:var(--muted);margin-bottom:8px}
  h1{font-size:12px;letter-spacing:.12em;text-transform:uppercase;margin:8px 0 4px}
  .meta{font-size:9px;color:var(--muted);line-height:1.35}
  .item{border-top:1px dashed var(--line);padding:6px 0;font-size:11px}
  .item-name{font-weight:600}
  .item-amt{text-align:right;font-weight:600;margin-top:2px}
  .totals{border-top:2px solid var(--ink);margin-top:8px;padding-top:8px;font-size:11px}
  .row{display:flex;justify-content:space-between;gap:8px;margin:2px 0;color:var(--muted)}
  .grand{font-size:13px;font-weight:700;color:var(--ink);margin-top:4px}
  .foot{margin-top:10px;font-size:8px;color:var(--muted);line-height:1.4;text-align:center}
</style></head><body>
  <img class="logo" src="${logoSrc}" alt="YYEKAH"/>
  <p class="center tag">Clothing that feels like home</p>
  <div class="center seller">
    ${escapeHtml(seller.name)}<br/>
    ${escapeHtml(seller.address)}<br/>
    GSTIN ${escapeHtml(seller.gstin)} · PAN ${escapeHtml(seller.pan)}
  </div>
  <div class="center">
    <h1>Tax invoice</h1>
    <p class="meta">${escapeHtml(invoiceNo)}<br/>${escapeHtml(invoiceDate)}<br/>Order ${escapeHtml(order.orderNumber)}</p>
  </div>
  <p class="meta" style="margin:10px 0 6px"><strong>Bill / ship to</strong><br/>${billTo || escapeHtml(order.email)}</p>
  <p class="meta">${escapeHtml(paymentLabel(order.paymentMethod))} · ${escapeHtml(paidOn)}<br/>Place of supply: ${escapeHtml(pos.name)} (${escapeHtml(pos.code)})</p>
  ${itemBlocks}${shipBlock}
  <div class="totals">
    <div class="row"><span>Items (incl. GST)</span><span>${inr(order.subtotalPaise)}</span></div>
    ${order.discountPaise ? `<div class="row"><span>Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</span><span>-${inr(order.discountPaise)}</span></div>` : ''}
    ${order.shippingPaise > 0 ? `<div class="row"><span>Delivery (incl. GST)</span><span>${inr(order.shippingPaise)}</span></div>` : ''}
    <div class="row"><span>Taxable value</span><span>${inr(tax.taxable)}</span></div>
    ${taxRows}
    <div class="row grand"><span>Total paid</span><span>${inr(order.totalPaise)}</span></div>
    <p class="meta" style="margin:8px 0 0;text-align:right">${escapeHtml(amountInWords(order.totalPaise))}</p>
  </div>
  <div class="foot">
    <p>Prices include GST. Computer-generated. No signature required.</p>
    ${demoLegal ? '<p>Demo GSTIN/PAN until Settings → Taxes are updated.</p>' : ''}
    <p>Support: ${escapeHtml(seller.email)}${seller.phone ? ` · ${escapeHtml(seller.phone)}` : ''}</p>
  </div>
</body></html>`;
  }

  const rows = order.items
    .map((i, idx) => {
      const hsn = i.hsnCode?.trim() || DEFAULT_HSN;
      const slice = tax.itemSlices[idx];
      const gstPct = ((slice?.bps ?? i.gstRateBps ?? 500) / 100).toFixed(1);
      const taxAmt = interState ? slice?.igst ?? 0 : (slice?.cgst ?? 0) + (slice?.sgst ?? 0);
      return `<tr>
          <td>${idx + 1}</td>
          <td>${escapeHtml(i.productName)}<br/><span class="meta">HSN ${escapeHtml(hsn)} · Size ${escapeHtml(i.size)} · Nos</span></td>
          <td class="num">${i.quantity}</td>
          <td class="num">${inr(slice?.taxable ?? 0)}</td>
          <td class="num">${gstPct}%</td>
          <td class="num">${inr(taxAmt)}</td>
          <td class="num">${inr(slice?.inclusive ?? i.unitPaise * i.quantity)}</td>
        </tr>`;
    })
    .join('');
  const shipRow = tax.shipping
    ? `<tr>
          <td></td>
          <td>Delivery charges<br/><span class="meta">SAC 996812</span></td>
          <td class="num">1</td>
          <td class="num">${inr(tax.shipping.taxable)}</td>
          <td class="num">${(tax.shipping.bps / 100).toFixed(1)}%</td>
          <td class="num">${inr(interState ? tax.shipping.igst : tax.shipping.cgst + tax.shipping.sgst)}</td>
          <td class="num">${inr(tax.shipping.inclusive)}</td>
        </tr>`
    : '';

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<title>${escapeHtml(invoicePrintTitle(order.orderNumber, 'a4'))}</title>
<style>
  :root{--ink:${INK};--terra:${TERRACOTTA};--muted:${MUTED};--line:${LINE};--cream:${CREAM}}
  @page{size:A4 portrait;margin:0}
  html,body{width:210mm}
  body{font-family:"Segoe UI",system-ui,sans-serif;color:var(--ink);margin:0 auto;padding:12mm;background:#fff;max-width:210mm}
  @media print{
    @page{margin:0}
    body{padding:12mm;max-width:none}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  }
  .brand{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid var(--ink);padding-bottom:16px;margin-bottom:20px}
  .brand img{height:52px;width:auto;object-fit:contain}
  .brand .tag{font-size:10px;text-transform:uppercase;letter-spacing:.2em;color:var(--terra);margin-top:6px}
  .doc-type{text-align:right}
  .doc-type strong{display:block;font-size:14px;letter-spacing:.12em;text-transform:uppercase;color:var(--terra)}
  .doc-type span{font-size:12px;color:var(--muted)}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:20px 0;font-size:12px;line-height:1.55}
  .box{padding:14px 16px;background:var(--cream);border:1px solid var(--line)}
  .box strong{display:block;font-size:9px;text-transform:uppercase;letter-spacing:.14em;color:var(--muted);margin-bottom:8px}
  table{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}
  th{background:var(--ink);color:#F7F1E8;font-size:9px;text-transform:uppercase;letter-spacing:.1em;padding:10px 8px;text-align:left}
  th.num,td.num{text-align:right}
  td{border-bottom:1px solid var(--line);padding:10px 8px;vertical-align:top}
  .meta{font-size:10px;color:var(--muted)}
  .totals{margin-top:20px;margin-left:auto;width:280px;font-size:12px;line-height:1.9}
  .totals .row{display:flex;justify-content:space-between;gap:16px;color:var(--muted)}
  .totals .grand{border-top:2px solid var(--ink);margin-top:8px;padding-top:8px;font-size:14px;font-weight:600;color:var(--ink)}
  .foot{margin-top:28px;padding-top:16px;border-top:1px solid var(--line);font-size:11px;color:var(--muted);line-height:1.6}
</style></head><body>
  <div class="brand">
    <div>
      <img src="${logoSrc}" alt="YYEKAH"/>
      <p class="tag">Clothing that feels like home</p>
      <p style="margin:10px 0 0;font-size:11px;color:var(--muted);line-height:1.5">
        ${escapeHtml(seller.name)}<br/>
        ${escapeHtml(seller.address)}<br/>
        GSTIN ${escapeHtml(seller.gstin)} · PAN ${escapeHtml(seller.pan)}
      </p>
    </div>
    <div class="doc-type">
      <strong>Tax invoice</strong>
      <span>${escapeHtml(invoiceNo)}</span><br/>
      <span>Date ${escapeHtml(invoiceDate)}</span><br/>
      <span>Order ${escapeHtml(order.orderNumber)}</span>
    </div>
  </div>
  <div class="grid">
    <div class="box"><strong>Bill / ship to</strong>${billTo || escapeHtml(order.email)}</div>
    <div class="box">
      <strong>Payment</strong>
      Status: ${escapeHtml(order.status.replace(/_/g, ' '))}<br/>
      Method: ${escapeHtml(paymentLabel(order.paymentMethod))}<br/>
      Paid on: ${escapeHtml(paidOn)}<br/>
      ${order.razorpayPaymentId ? `Payment ref: ${escapeHtml(order.razorpayPaymentId)}<br/>` : ''}
      Email: ${escapeHtml(order.email)}
      ${order.phone ? `<br/>Phone: ${escapeHtml(order.phone)}` : ''}
      <br/>Place of supply: ${escapeHtml(pos.name)} (${escapeHtml(pos.code)})
      <br/>Reverse charge: No
    </div>
  </div>
  <table>
    <thead><tr><th>#</th><th>Item</th><th class="num">Qty</th><th class="num">Taxable</th><th class="num">GST</th><th class="num">${interState ? 'IGST' : 'Tax'}</th><th class="num">Amount</th></tr></thead>
    <tbody>${rows}${shipRow}</tbody>
  </table>
  <div class="totals">
    <div class="row"><span>Items (incl. GST)</span><span>${inr(order.subtotalPaise)}</span></div>
    ${order.discountPaise ? `<div class="row"><span>Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</span><span>-${inr(order.discountPaise)}</span></div>` : ''}
    ${order.shippingPaise > 0 ? `<div class="row"><span>Delivery (incl. GST)</span><span>${inr(order.shippingPaise)}</span></div>` : ''}
    <div class="row"><span>Taxable value</span><span>${inr(tax.taxable)}</span></div>
    ${taxRows}
    <div class="row grand"><span>Total paid</span><span>${inr(order.totalPaise)}</span></div>
    <p class="meta" style="margin:10px 0 0;text-align:right">${escapeHtml(amountInWords(order.totalPaise))}</p>
  </div>
  <div class="foot">
    <p>Prices include GST. Tax is extracted from the inclusive amount (not added on top). Place of supply is the delivery state. Reverse charge: No.</p>
    ${demoLegal ? '<p>Demo GSTIN/PAN until Console → Settings → Taxes are updated.</p>' : ''}
    <p>Computer-generated tax invoice. No signature required.</p>
    <p>Support: ${escapeHtml(seller.email)}${seller.phone ? ` · ${escapeHtml(seller.phone)}` : ''}</p>
  </div>
</body></html>`;
}

export function renderInvoicePdf(
  order: InvoiceOrder,
  store: StoreBits,
  gstOpts?: { defaultGstRateBps?: number; freightGstRateBps?: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 36,
      info: {
        Title: invoicePrintTitle(order.orderNumber),
        Author: 'YYEKAH',
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const fontRegular = assetPath('fonts', 'NotoSans-Regular.ttf');
    const fontBold = assetPath('fonts', 'NotoSans-Bold.ttf');
    const logoPath = assetPath('brand', 'logo-ink.png');
    const hasFonts = existsSync(fontRegular) && existsSync(fontBold);
    if (hasFonts) {
      doc.registerFont('Body', fontRegular);
      doc.registerFont('BodyBold', fontBold);
    }
    const F = hasFonts ? 'Body' : 'Helvetica';
    const FB = hasFonts ? 'BodyBold' : 'Helvetica-Bold';

    const seller = sellerBlock(store);
    const pos = placeOfSupply(order);
    const interState = pos.code !== seller.stateCode;
    const invoiceNo = invoiceNumber(order.orderNumber, order.taxInvoiceNumber);
    const invoiceDate = formatDate(order.paidAt || order.createdAt);
    const paidOn = formatDateTime(order.paidAt || order.createdAt);

    const billLines = [
      order.shippingName,
      order.shippingLine1,
      order.shippingLine2,
      [order.shippingCity, order.shippingState, order.shippingPincode]
        .filter(Boolean)
        .join(', '),
      order.shippingState
        ? `State: ${order.shippingState}${stateCode(order.shippingState) ? ` (${stateCode(order.shippingState)})` : ''}`
        : '',
    ].filter(Boolean) as string[];

    const tax = taxBreakup(
      order.items,
      order.discountPaise,
      order.shippingPaise,
      interState,
      gstOpts,
    );
    const leftX = doc.page.margins.left;
    const usable =
      doc.page.width - doc.page.margins.left - doc.page.margins.right;

    let headerBottom = 48;
    if (existsSync(logoPath)) {
      doc.image(logoPath, leftX, 32, { height: 38 });
      headerBottom = 78;
    } else {
      doc.fillColor(INK).font(FB).fontSize(20).text('YYEKAH', leftX, 36);
      headerBottom = 64;
    }

    doc
      .fillColor(TERRACOTTA)
      .font(F)
      .fontSize(7.5)
      .text('CLOTHING THAT FEELS LIKE HOME', leftX, headerBottom - 6, {
        characterSpacing: 1.1,
      });

    doc
      .fillColor(TERRACOTTA)
      .font(FB)
      .fontSize(11)
      .text('TAX INVOICE', leftX, 34, { width: usable, align: 'right' });
    doc
      .fillColor(MUTED)
      .font(F)
      .fontSize(9)
      .text(invoiceNo, leftX, 50, { width: usable, align: 'right' })
      .text(`Date ${invoiceDate}`, leftX, 62, {
        width: usable,
        align: 'right',
      })
      .text(`Order ${order.orderNumber}`, leftX, 74, {
        width: usable,
        align: 'right',
      });

    const ruleY = Math.max(headerBottom + 10, 92);
    doc
      .moveTo(leftX, ruleY)
      .lineTo(leftX + usable, ruleY)
      .lineWidth(1.25)
      .strokeColor(INK)
      .stroke();

    let sy = ruleY + 14;
    doc.font(FB).fillColor(INK).fontSize(9).text(seller.name, leftX, sy);
    sy = doc.y + 3;
    doc
      .font(F)
      .fillColor(MUTED)
      .text(seller.address, leftX, sy, { width: usable * 0.64, lineGap: 1.5 });
    sy = doc.y + 3;
    doc.text(`GSTIN ${seller.gstin}  ·  PAN ${seller.pan}`, leftX, sy);

    const gap = 12;
    const colW = (usable - gap) / 2;
    const boxPadX = 12;
    const boxPadTop = 11;
    const boxPadBottom = 14;
    const labelGap = 7;
    const lineGap = 2;
    const bodySize = 8.5;
    const topY = doc.y + 14;
    const innerW = colW - boxPadX * 2;

    const payLines = [
      `Status: ${order.status.replace(/_/g, ' ')}`,
      `Method: ${paymentLabel(order.paymentMethod)}`,
      `Paid on: ${paidOn}`,
      ...(order.razorpayPaymentId ? [`Ref: ${order.razorpayPaymentId}`] : []),
      `Email: ${order.email}`,
      ...(order.phone ? [`Phone: ${order.phone}`] : []),
      `Place of supply: ${pos.name} (${pos.code})`,
      'Reverse charge: No',
    ];

    const measureBlock = (lines: string[]) => {
      let h = 0;
      doc.font(F).fontSize(bodySize);
      for (const line of lines) {
        h += doc.heightOfString(line, { width: innerW }) + lineGap;
      }
      return Math.max(0, h - lineGap);
    };

    const billBodyH = measureBlock(
      billLines.length ? billLines : [order.email],
    );
    const payBodyH = measureBlock(payLines);
    const boxH =
      boxPadTop + 9 + labelGap + Math.max(billBodyH, payBodyH) + boxPadBottom;

    doc.rect(leftX, topY, colW, boxH).fillAndStroke(CREAM, LINE);
    doc
      .fillColor(MUTED)
      .font(FB)
      .fontSize(7.5)
      .text('BILL / SHIP TO', leftX + boxPadX, topY + boxPadTop);
    doc.fillColor(INK).font(F).fontSize(bodySize);
    let by = topY + boxPadTop + 9 + labelGap;
    for (const line of billLines.length ? billLines : [order.email]) {
      doc.text(line, leftX + boxPadX, by, { width: innerW, lineGap: 1 });
      by = doc.y + lineGap;
    }

    const rightX = leftX + colW + gap;
    doc.rect(rightX, topY, colW, boxH).fillAndStroke(CREAM, LINE);
    doc
      .fillColor(MUTED)
      .font(FB)
      .fontSize(7.5)
      .text('PAYMENT', rightX + boxPadX, topY + boxPadTop);
    doc.fillColor(INK).font(F).fontSize(bodySize);
    let py = topY + boxPadTop + 9 + labelGap;
    for (const line of payLines) {
      doc.text(line, rightX + boxPadX, py, { width: innerW, lineGap: 1 });
      py = doc.y + lineGap;
    }

    doc.y = topY + boxH + 16;

    const col = {
      idx: { x: leftX, w: usable * 0.05 },
      item: { x: leftX + usable * 0.05, w: usable * 0.32 },
      qty: { x: leftX + usable * 0.37, w: usable * 0.07 },
      taxable: { x: leftX + usable * 0.44, w: usable * 0.15 },
      gst: { x: leftX + usable * 0.59, w: usable * 0.08 },
      taxAmt: { x: leftX + usable * 0.67, w: usable * 0.15 },
      amount: { x: leftX + usable * 0.82, w: usable * 0.18 },
    };

    const tableTop = doc.y;
    doc.rect(leftX, tableTop, usable, 20).fill(INK);
    const headY = tableTop + 6;
    doc.fillColor('#FFFFFF').fontSize(7).font(FB);
    doc.text('#', col.idx.x + 4, headY, { width: col.idx.w - 4 });
    doc.text('ITEM', col.item.x, headY, { width: col.item.w });
    doc.text('QTY', col.qty.x, headY, { width: col.qty.w, align: 'right' });
    doc.text('TAXABLE', col.taxable.x, headY, {
      width: col.taxable.w,
      align: 'right',
    });
    doc.text('GST', col.gst.x, headY, { width: col.gst.w, align: 'right' });
    doc.text(interState ? 'IGST' : 'TAX', col.taxAmt.x, headY, {
      width: col.taxAmt.w,
      align: 'right',
    });
    doc.text('AMOUNT', col.amount.x, headY, {
      width: col.amount.w - 4,
      align: 'right',
    });
    doc.y = tableTop + 24;
    doc.font(F).fillColor(INK).fontSize(8);

    const drawLine = (
      indexLabel: string,
      label: string,
      qty: string,
      slice: GstSlice,
    ) => {
      if (doc.y > doc.page.height - 170) {
        doc.addPage();
        doc.y = 40;
      }
      const rowY = doc.y;
      const taxAmt = interState ? slice.igst : slice.cgst + slice.sgst;
      const gstPct = `${(slice.bps / 100).toFixed(1)}%`;
      doc.fillColor(INK).text(indexLabel, col.idx.x + 4, rowY, {
        width: col.idx.w - 4,
      });
      doc.text(label, col.item.x, rowY, { width: col.item.w - 6, lineGap: 1.5 });
      const afterName = doc.y;
      doc.text(qty, col.qty.x, rowY, { width: col.qty.w, align: 'right' });
      doc.text(inr(slice.taxable), col.taxable.x, rowY, {
        width: col.taxable.w,
        align: 'right',
      });
      doc.text(gstPct, col.gst.x, rowY, { width: col.gst.w, align: 'right' });
      doc.text(inr(taxAmt), col.taxAmt.x, rowY, {
        width: col.taxAmt.w,
        align: 'right',
      });
      doc.text(inr(slice.inclusive), col.amount.x, rowY, {
        width: col.amount.w - 4,
        align: 'right',
      });
      doc.y = Math.max(afterName, rowY + 14) + 6;
      doc
        .moveTo(leftX, doc.y - 3)
        .lineTo(leftX + usable, doc.y - 3)
        .strokeColor(LINE)
        .lineWidth(0.5)
        .stroke();
    };

    order.items.forEach((item, index) => {
      const hsn = item.hsnCode?.trim() || DEFAULT_HSN;
      const slice = tax.itemSlices[index] ?? sliceInclusive(
        item.unitPaise * item.quantity,
        item.gstRateBps ?? 500,
        interState,
      );
      drawLine(
        String(index + 1),
        `${item.productName}\nHSN ${hsn} · Size ${item.size} · Nos`,
        String(item.quantity),
        slice,
      );
    });
    if (tax.shipping) {
      drawLine(
        '',
        'Delivery charges\nSAC 996812',
        '1',
        tax.shipping,
      );
    }

    doc.moveDown(0.9);
    const totalsW = Math.min(240, usable * 0.46);
    const totalsX = leftX + usable - totalsW;
    const row = (label: string, value: string, bold = false) => {
      const y0 = doc.y;
      doc
        .font(bold ? FB : F)
        .fontSize(bold ? 11 : 9)
        .fillColor(bold ? INK : MUTED)
        .text(label, totalsX, y0, { width: totalsW * 0.52 });
      doc.text(value, totalsX + totalsW * 0.52, y0, {
        width: totalsW * 0.48,
        align: 'right',
      });
      doc.y = y0 + (bold ? 16 : 13);
    };

    row('Items (incl. GST)', inr(order.subtotalPaise));
    if (order.discountPaise) {
      row(
        `Discount${order.couponCode ? ` (${order.couponCode})` : ''}`,
        `-${inr(order.discountPaise)}`,
      );
    }
    if (order.shippingPaise > 0) {
      row('Delivery (incl. GST)', inr(order.shippingPaise));
    }
    row('Taxable value', inr(tax.taxable));
    if (interState) {
      row('IGST', inr(tax.igst));
    } else {
      row('CGST', inr(tax.cgst));
      row('SGST', inr(tax.sgst));
    }
    doc
      .moveTo(totalsX, doc.y)
      .lineTo(totalsX + totalsW, doc.y)
      .strokeColor(INK)
      .lineWidth(1)
      .stroke();
    doc.moveDown(0.45);
    row('Total paid', inr(order.totalPaise), true);
    doc
      .font(F)
      .fontSize(8)
      .fillColor(MUTED)
      .text(amountInWords(order.totalPaise), totalsX, doc.y + 2, {
        width: totalsW,
        align: 'right',
      });

    const demoLegal = !store.gstin?.trim();
    const footerY = Math.min(
      Math.max(doc.y + 28, doc.page.height - 90),
      doc.page.height - 82,
    );
    doc
      .moveTo(leftX, footerY)
      .lineTo(leftX + usable, footerY)
      .strokeColor(LINE)
      .lineWidth(0.8)
      .stroke();
    doc.fillColor(MUTED).font(F).fontSize(7.5);
    doc.text(
      'Prices include GST. Tax shown is extracted from the inclusive amount, not added on top. Place of supply is the delivery state. Reverse charge: No. Computer-generated tax invoice — no signature required.',
      leftX,
      footerY + 8,
      { width: usable },
    );
    if (demoLegal) {
      doc.text(
        'Demo GSTIN/PAN until Console → Settings → Taxes are updated.',
        leftX,
        doc.y + 2,
        { width: usable },
      );
    }
    doc.text(
      `Support: ${seller.email}${seller.phone ? ` · ${seller.phone}` : ''}`,
      leftX,
      doc.y + 2,
      { width: usable },
    );

    doc.end();
  });
}
