/** Shared Delhivery 4×6 packing-slip HTML (CODE128) for official fallback + simulator. */

export function waybillFilename(orderNumber: string, awb: string): string {
  const safe = (s: string) =>
    s.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'waybill';
  return `YYEKAH-${safe(orderNumber)}-${safe(awb)}.pdf`;
}

export function waybillTitle(orderNumber: string, awb: string): string {
  return waybillFilename(orderNumber, awb).replace(/\.pdf$/i, '');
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
};

/**
 * Delhivery packing-slip layout when pdf=true is unavailable.
 * Spec: pdf=false JSON is rendered with encoding 128 (CODE128), 4R (4×6).
 */
export function buildDelhiveryStyleLabelHtml(
  input: DelhiveryStyleLabelInput,
): string {
  const awb = input.awb.trim();
  const oid = input.orderNumber.trim() || awb;
  const payType = input.payType?.trim() || 'Pre-paid';
  const sort = input.sortCode?.trim() || '';
  const products = (input.products || 'Merchandise').slice(0, 48);
  const title = waybillTitle(oid, awb);
  const e = esc;

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><title>${e(title)}</title>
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
    ${e(input.consignee)}<br/>
    ${e(input.addrLine)}<br/>
    ${e(input.cityLine)}<br/>
    Ph ${e(input.phone)}
  </div>
  <hr class="hr"/>
  <div class="sec muted">
    <strong>Return / pickup</strong>
    ${e(input.pickupName)}<br/>
    ${e(input.returnAddr)}
  </div>
  <hr class="hr"/>
  <div class="row sec">
    <div>
      <strong>Order</strong>
      ${e(oid)}
    </div>
    <div class="muted" style="text-align:right">
      ${input.weight ? `Wt ${e(input.weight)} kg<br/>` : ''}
      ${e(products)}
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
