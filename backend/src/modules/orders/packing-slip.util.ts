type SlipOrder = {
  orderNumber: string;
  email: string;
  phone: string | null;
  status: string;
  paymentMethod: string | null;
  paidAt: Date | null;
  createdAt: Date;
  subtotalPaise: number;
  shippingPaise: number;
  discountPaise: number;
  totalPaise: number;
  shippingName: string | null;
  shippingLine1: string | null;
  shippingLine2: string | null;
  shippingCity: string | null;
  shippingState: string | null;
  shippingPincode: string | null;
  trackingNumber: string | null;
  courier: string | null;
  items: {
    productName: string;
    size: string;
    quantity: number;
    unitPaise: number;
  }[];
};

function inr(paise: number) {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function renderPackingSlipHtml(
  order: SlipOrder,
  store: { gstin?: string | null; supportEmail?: string | null },
): string {
  const ship = [
    order.shippingName,
    order.shippingLine1,
    order.shippingLine2,
    [order.shippingCity, order.shippingState, order.shippingPincode]
      .filter(Boolean)
      .join(', '),
  ]
    .filter(Boolean)
    .join('<br/>');

  const rows = order.items
    .map(
      (i) =>
        `<tr><td>${escapeHtml(i.productName)}</td><td>${escapeHtml(i.size)}</td><td style="text-align:center">${i.quantity}</td><td style="text-align:right">${inr(i.unitPaise)}</td><td style="text-align:right">${inr(i.unitPaise * i.quantity)}</td></tr>`,
    )
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Packing slip ${escapeHtml(order.orderNumber)}</title>
<style>
  body{font-family:Georgia,serif;color:#1a1512;margin:32px;max-width:720px}
  h1{font-size:22px;margin:0 0 4px}
  .meta{font-size:13px;color:#666;margin-bottom:24px}
  table{width:100%;border-collapse:collapse;font-size:13px;margin-top:16px}
  th,td{border-bottom:1px solid #e8e0d8;padding:8px 4px;text-align:left}
  th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#888}
  .totals{margin-top:16px;font-size:13px;text-align:right}
  .ship{margin-top:24px;padding:16px;background:#faf6f0;border-radius:8px;font-size:13px;line-height:1.6}
  @media print{body{margin:16px}}
</style></head><body>
  <h1>YYEKAH · Packing slip</h1>
  <div class="meta">Order <strong>${escapeHtml(order.orderNumber)}</strong> · ${escapeHtml(order.status)} · ${order.createdAt.toLocaleString('en-IN')}</div>
  <div class="ship"><strong>Ship to</strong><br/>${ship || '—'}</div>
  <table>
    <thead><tr><th>Item</th><th>Size</th><th>Qty</th><th>Unit</th><th>Line</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    Subtotal ${inr(order.subtotalPaise)}<br/>
    ${order.discountPaise ? `Discount −${inr(order.discountPaise)}<br/>` : ''}
    Shipping ${order.shippingPaise ? inr(order.shippingPaise) : 'Free'}<br/>
    <strong>Total ${inr(order.totalPaise)}</strong>
  </div>
  ${order.trackingNumber ? `<p style="margin-top:20px;font-size:13px">Tracking: ${escapeHtml(order.trackingNumber)}${order.courier ? ` · ${escapeHtml(order.courier)}` : ''}</p>` : ''}
  ${store.gstin ? `<p style="font-size:12px;color:#888;margin-top:24px">GSTIN ${escapeHtml(store.gstin)}</p>` : ''}
  ${store.supportEmail ? `<p style="font-size:12px;color:#888">${escapeHtml(store.supportEmail)}</p>` : ''}
  <script>window.onload=function(){window.print()}</script>
</body></html>`;
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
