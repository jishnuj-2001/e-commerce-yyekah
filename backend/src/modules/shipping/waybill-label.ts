import { brandLogoImgSrc } from './brand-print';
import type { LabelPaper } from './brand-print';

function safePrintToken(s: string, fallback = 'waybill'): string {
  return s.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || fallback;
}

/** YYEKAH-{order}-Label.pdf — Thermal / AWB only as suffix when needed. */
export function waybillFilename(
  orderNumber: string,
  awb?: string,
  paper?: LabelPaper,
): string {
  const thermal = paper === '4x6' ? '-Thermal' : '';
  const awbPart = awb?.trim() ? `-${safePrintToken(awb)}` : '';
  return `YYEKAH-${safePrintToken(orderNumber, 'order')}-Label${thermal}${awbPart}.pdf`;
}

export function waybillTitle(
  orderNumber: string,
  awb?: string,
  paper?: LabelPaper,
): string {
  return waybillFilename(orderNumber, awb, paper).replace(/\.pdf$/i, '');
}

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export type DelhiveryStyleLabelInput = {
  awb: string;
  orderNumber: string;
  payType?: string;
  sortCode?: string;
  consignee: string;
  addrLine: string;
  cityLine: string;
  phone: string;
  pickupName: string;
  returnAddr: string;
  weight?: string;
  products?: string;
  brand?: string;
  service?: string;
  fromName?: string;
  boxIndex?: number;
  boxCount?: number;
  itemCount?: number;
  deliveryNo?: string;
  collectAmountInr?: number;
  legalName?: string;
  registeredAddress?: string;
  gstin?: string;
  supportEmail?: string;
  paper?: LabelPaper;
  boxType?: string;
  qrPayload?: string;
  logoSrc?: string;
};

function isCod(payType: string): boolean {
  return /cod|cash/i.test(payType);
}

/** Pack + merchant extras shared by Delhivery fallback and simulator labels. */
export function shipmentLabelExtras(input: {
  packIndex?: number;
  packCount?: number;
  itemCount?: number;
  deliveryNo?: string;
  totalAmountInr?: number;
  merchant?: {
    brand?: string;
    fromName?: string;
    legalName?: string;
    registeredAddress?: string;
    gstin?: string;
    supportEmail?: string;
  };
  service?: string;
  boxType?: string;
  qrPayload?: string;
}): Pick<
  DelhiveryStyleLabelInput,
  | 'brand'
  | 'fromName'
  | 'boxIndex'
  | 'boxCount'
  | 'itemCount'
  | 'deliveryNo'
  | 'collectAmountInr'
  | 'legalName'
  | 'registeredAddress'
  | 'gstin'
  | 'supportEmail'
  | 'service'
  | 'boxType'
  | 'qrPayload'
> {
  const m = input.merchant;
  return {
    brand: m?.brand,
    fromName: m?.fromName,
    boxIndex: input.packIndex,
    boxCount: input.packCount,
    itemCount: input.itemCount,
    deliveryNo: input.deliveryNo,
    collectAmountInr: input.totalAmountInr,
    legalName: m?.legalName,
    registeredAddress: m?.registeredAddress,
    gstin: m?.gstin,
    supportEmail: m?.supportEmail,
    service: input.service,
    boxType: input.boxType,
    qrPayload: input.qrPayload,
  };
}

function a4Css(): string {
  return `
  @page{size:A4 portrait;margin:0}
  html,body{width:210mm;min-height:297mm;margin:0}
  body{padding:12mm;font-family:Arial,Helvetica,sans-serif;color:#111;background:#fff}
  .slip{width:186mm;min-height:273mm;margin:0 auto;border:1.5px solid #111;padding:16px;display:flex;flex-direction:column;gap:10px;box-sizing:border-box}
  .top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
  .logo{height:48px;width:auto;max-width:220px;object-fit:contain;display:block}
  .brand{font-size:28px;font-weight:800;letter-spacing:.04em;line-height:1}
  .meta{text-align:right;font-size:13px;line-height:1.45;font-weight:700}
  .grid{display:grid;grid-template-columns:1.2fr .8fr;gap:16px}
  .k{font-size:10px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;margin-bottom:2px}
  .v{font-size:14px;line-height:1.35}
  .name{font-size:18px;font-weight:800;text-transform:uppercase}
  .awb{font-size:16px;font-weight:800;letter-spacing:.04em;word-break:break-all}
  .bc{line-height:0} .bc svg{max-width:100%;height:auto}
  .pay{font-size:14px;font-weight:800;line-height:1.3;text-transform:uppercase}
  .amt{font-size:15px;font-weight:800;margin-top:4px}
  .ids .k{display:inline;margin-right:6px}
  .ids .v{display:inline;font-weight:700;font-size:14px}
  .mid{display:grid;grid-template-columns:1fr 110px;gap:16px;align-items:end}
  .qr{width:110px;height:110px} .qr svg{width:110px;height:110px}
  .ret{font-size:13px;line-height:1.4}
  .decl{font-size:10px;line-height:1.4;color:#333;border-top:1px solid #111;padding-top:8px}
  .legal{font-size:10px;line-height:1.4;text-align:center;border-top:1px solid #111;padding-top:8px;margin-top:auto}
  .foot{display:flex;justify-content:space-between;font-size:11px;font-weight:700;margin-top:6px}
  hr{border:0;border-top:1px solid #111;margin:4px 0}
  @media print{
    @page{margin:0}
    html,body{width:auto;min-height:0;margin:0;padding:12mm}
    .slip{width:auto;min-height:0;padding:16px;page-break-after:avoid}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  }`;
}

function thermalCss(): string {
  return `
  @page{size:4in 6in portrait;margin:0}
  html,body{width:4in;height:6in;margin:0;overflow:hidden}
  body{padding:0;font-family:Arial,Helvetica,sans-serif;color:#111;background:#fff}
  .slip{width:4in;height:6in;max-height:6in;overflow:hidden;border:1px solid #111;padding:8px 9px 6px;display:flex;flex-direction:column;gap:5px;box-sizing:border-box}
  .top{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
  .logo{height:28px;width:auto;max-width:140px;object-fit:contain;display:block}
  .brand{font-size:18px;font-weight:800;letter-spacing:.04em;line-height:1}
  .meta{text-align:right;font-size:10px;line-height:1.35;font-weight:700}
  .grid{display:grid;grid-template-columns:1.15fr .85fr;gap:8px}
  .k{font-size:8px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;margin-bottom:1px}
  .v{font-size:11px;line-height:1.3}
  .name{font-size:13px;font-weight:800;text-transform:uppercase}
  .awb{font-size:13px;font-weight:800;letter-spacing:.04em;word-break:break-all}
  .bc{line-height:0} .bc svg{max-width:100%;height:auto}
  .pay{font-size:11px;font-weight:800;line-height:1.25;text-transform:uppercase}
  .amt{font-size:12px;font-weight:800;margin-top:2px}
  .ids .k{display:inline;margin-right:4px}
  .ids .v{display:inline;font-weight:700}
  .mid{display:grid;grid-template-columns:1fr 72px;gap:8px;align-items:end}
  .qr{width:72px;height:72px} .qr svg{width:72px;height:72px}
  .ret{font-size:10px;line-height:1.3}
  .decl{font-size:7px;line-height:1.25;color:#333;border-top:1px solid #111;padding-top:4px}
  .legal{font-size:7.5px;line-height:1.3;text-align:center;border-top:1px solid #111;padding-top:4px;margin-top:auto}
  .foot{display:flex;justify-content:space-between;font-size:8px;font-weight:700}
  hr{border:0;border-top:1px solid #111;margin:2px 0}
  @media print{
    html,body{width:4in;height:6in;padding:0;margin:0}
    .slip{page-break-after:avoid;page-break-inside:avoid}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  }`;
}

/**
 * Merchant packing slip. Default A4 (branded). Pass paper:'4x6' for the label printer.
 */
export function buildDelhiveryStyleLabelHtml(
  input: DelhiveryStyleLabelInput,
): string {
  const awb = input.awb.trim();
  const oid = input.orderNumber.trim() || awb;
  const payType = input.payType?.trim() || 'Pre-paid';
  const sort = input.sortCode?.trim() || '';
  const brand = (input.brand || 'YYEKAH').trim();
  const service = (input.service || 'Delhivery Surface').trim();
  const fromName = (input.fromName || input.pickupName || brand).trim();
  const boxIndex = Math.max(1, input.boxIndex ?? 1);
  const boxCount = Math.max(boxIndex, input.boxCount ?? 1);
  const itemCount = Math.max(1, input.itemCount ?? 1);
  const deliveryNo = (input.deliveryNo || oid).trim();
  const boxType = (input.boxType || '').trim();
  const weight = (input.weight || '').trim();
  const prepaid = !isCod(payType);
  const amount = prepaid
    ? 'NIL'
    : input.collectAmountInr != null
      ? `₹${input.collectAmountInr}`
      : 'COD';
  const support = (input.supportEmail || 'hello@yyekah.com').trim();
  const legalName = (input.legalName || fromName).trim();
  const registered = (input.registeredAddress || '').trim();
  const gstin = (input.gstin || '').trim();
  const paper: LabelPaper = input.paper === '4x6' ? '4x6' : 'a4';
  const title = waybillTitle(oid, awb, paper);
  const logoSrc = input.logoSrc || brandLogoImgSrc();
  const qrPayload = (input.qrPayload || '').trim();
  const e = esc;
  const awbBcH = paper === 'a4' ? 56 : 44;
  const oidBcH = paper === 'a4' ? 40 : 32;

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>${e(title)}</title>
<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js"></script>
<style>
  *{box-sizing:border-box}
  ${paper === 'a4' ? a4Css() : thermalCss()}
</style></head><body>
<div class="slip">
  <div class="top">
    <div>${
      logoSrc
        ? `<img class="logo" src="${logoSrc}" alt="${e(brand)}"/>`
        : `<div class="brand">${e(brand)}</div>`
    }</div>
    <div class="meta">
      ${e(service)}<br/>
      ${sort ? `${e(sort)}<br/>` : ''}
      Box No : ${boxIndex} / ${boxCount}<br/>
      ${boxType ? `Box Type : ${e(boxType)}<br/>` : ''}
      ${weight ? `Weight : ${e(weight)}` : ''}
    </div>
  </div>
  <div class="grid">
    <div>
      <div class="k">From</div>
      <div class="v">${e(fromName)}</div>
      <div class="k" style="margin-top:6px">Ship to</div>
      <div class="name">${e(input.consignee)}</div>
      <div class="v">${e(input.addrLine)}<br/>${e(input.cityLine)}${
        input.phone ? `<br/>${e(input.phone)}` : ''
      }</div>
    </div>
    <div>
      <div class="k">Tracking#</div>
      <div class="awb">${e(awb)}</div>
    </div>
  </div>
  <div class="bc"><svg id="bc-awb"></svg></div>
  <div class="grid">
    <div></div>
    <div>
      <div class="pay">${prepaid ? 'Prepaid shipment<br/>Do not collect cash' : 'Cash on delivery<br/>Collect cash'}</div>
      <div class="amt">AMOUNT : ${e(amount)}</div>
    </div>
  </div>
  <div class="ids v">
    <div><span class="k">Order# :</span> ${e(oid)}</div>
    <div><span class="k">Delivery# :</span> ${e(deliveryNo)}</div>
  </div>
  <div class="bc"><svg id="bc-oid"></svg></div>
  <div class="mid">
    <div class="v"><strong>Item(s) in the Box:</strong> ${itemCount}</div>
    <div class="qr" id="qr"></div>
  </div>
  <hr/>
  <div class="ret">
    <div class="k">Return if undelivered to</div>
    <strong>${e(input.pickupName || fromName)}</strong><br/>
    ${e(input.returnAddr)}
  </div>
  <div class="decl">CUSTOMER SELF DECLARATION: I hereby confirm that the content of this package are being purchased for my internal and personal purpose and not for resale. I further understand and agree to ${e(brand)} Terms and Conditions.</div>
  <div class="legal">
    ${legalName ? `Registered Address for ${e(legalName)}` : ''}${
      registered ? `<br/>${e(registered)}` : ''
    }${gstin ? `<br/>GSTIN ${e(gstin)}` : ''}
    <br/>For more information on your order or to return an item write to ${e(support)}
    <div class="foot"><span></span><span>${boxIndex} / ${boxCount}</span></div>
  </div>
</div>
<script>
(function(){
  var awb=${JSON.stringify(awb)};
  var delivery=${JSON.stringify(deliveryNo)};
  var qrPayload=${JSON.stringify(qrPayload)};
  var awbH=${awbBcH};
  var oidH=${oidBcH};
  function barcodes(){
    if(!window.JsBarcode) return;
    try{
      JsBarcode("#bc-awb", awb, {format:"CODE128", width:1.45, height:awbH, displayValue:false, margin:0});
      JsBarcode("#bc-oid", delivery, {format:"CODE128", width:1.15, height:oidH, displayValue:false, margin:0});
    }catch(e){}
  }
  function qr(){
    if(!qrPayload || typeof qrcode!=="function") return;
    try{
      var q=qrcode(0,"M");
      q.addData(qrPayload);
      q.make();
      document.getElementById("qr").innerHTML=q.createSvgTag({cellSize:2,margin:0,scalable:true});
    }catch(e){}
  }
  function draw(){ barcodes(); qr(); }
  if(window.JsBarcode && typeof qrcode==="function"){ draw(); }
  else {
    var t=setInterval(function(){
      if(window.JsBarcode && typeof qrcode==="function"){ clearInterval(t); draw(); }
    },50);
    setTimeout(function(){ clearInterval(t); draw(); },2500);
  }
})();
</script>
</body></html>`;
}
