import PDFDocument from 'pdfkit';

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
  email: string;
  phone: string | null;
  status: string;
  paymentMethod: string | null;
  razorpayPaymentId: string | null;
  paidAt: Date | null;
  createdAt: Date;
  subtotalPaise: number;
  shippingPaise: number;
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
};

function inr(paise: number) {
  return `Rs ${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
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

/** GST-inclusive line → taxable + tax (assumes same-state CGST/SGST split). */
function taxBreakup(items: InvoiceLine[]) {
  let taxable = 0;
  let cgst = 0;
  let sgst = 0;
  for (const item of items) {
    const amount = item.unitPaise * item.quantity;
    const bps = Math.max(0, item.gstRateBps ?? 500);
    const denom = 10000 + bps;
    const lineTaxable = Math.round((amount * 10000) / denom);
    const lineTax = amount - lineTaxable;
    const half = Math.floor(lineTax / 2);
    taxable += lineTaxable;
    cgst += half;
    sgst += lineTax - half;
  }
  return { taxable, cgst, sgst, igst: 0 };
}

/** Kept for email / legacy HTML previews. */
export function renderInvoiceHtml(
  order: InvoiceOrder,
  store: StoreBits,
): string {
  const billTo = [
    order.shippingName,
    order.shippingLine1,
    order.shippingLine2,
    [order.shippingCity, order.shippingState, order.shippingPincode]
      .filter(Boolean)
      .join(', '),
  ]
    .filter(Boolean)
    .join('<br/>');

  const tax = taxBreakup(order.items);

  const rows = order.items
    .map(
      (i) =>
        `<tr>
          <td>${escapeHtml(i.productName)}${i.hsnCode ? `<br/><span style="font-size:11px;color:#888">HSN ${escapeHtml(i.hsnCode)}</span>` : ''}</td>
          <td>${escapeHtml(i.size)}</td>
          <td style="text-align:center">${i.quantity}</td>
          <td style="text-align:right">${inr(i.unitPaise)}</td>
          <td style="text-align:right">${inr(i.unitPaise * i.quantity)}</td>
        </tr>`,
    )
    .join('');

  const paidOn = order.paidAt
    ? order.paidAt.toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : order.createdAt.toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });

  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
<title>Invoice ${escapeHtml(order.orderNumber)}</title>
<style>
  body{font-family:Georgia,serif;color:#1a1512;margin:32px;max-width:760px}
  h1{font-size:24px;margin:0 0 4px;letter-spacing:.02em}
  .brand{font-size:11px;text-transform:uppercase;letter-spacing:.18em;color:#888;margin-bottom:20px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:24px 0;font-size:13px;line-height:1.55}
  .box{padding:14px 16px;background:#faf6f0;border:1px solid #e8e0d8}
  .box strong{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.12em;color:#888;margin-bottom:6px}
  table{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}
  th,td{border-bottom:1px solid #e8e0d8;padding:8px 4px;text-align:left}
  th{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#888}
  .totals{margin-top:20px;font-size:13px;text-align:right;line-height:1.8}
  .foot{margin-top:28px;padding-top:16px;border-top:1px solid #e8e0d8;font-size:12px;color:#666}
</style></head><body>
  <p class="brand">YYEKAH · Tax invoice</p>
  <h1>Invoice</h1>
  <p style="font-size:13px;color:#666;margin:0">Order <strong>${escapeHtml(order.orderNumber)}</strong></p>
  <div class="grid">
    <div class="box"><strong>Bill to</strong>${billTo || escapeHtml(order.email)}</div>
    <div class="box">
      <strong>Payment</strong>
      Status: ${escapeHtml(order.status.replace(/_/g, ' '))}<br/>
      Method: ${escapeHtml(paymentLabel(order.paymentMethod))}<br/>
      Paid on: ${escapeHtml(paidOn)}<br/>
      ${order.razorpayPaymentId ? `Ref: ${escapeHtml(order.razorpayPaymentId)}<br/>` : ''}
      Email: ${escapeHtml(order.email)}
      ${order.phone ? `<br/>Phone: ${escapeHtml(order.phone)}` : ''}
    </div>
  </div>
  <table>
    <thead><tr><th>Item</th><th>Size</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    Subtotal ${inr(order.subtotalPaise)}<br/>
    ${order.discountPaise ? `Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''} -${inr(order.discountPaise)}<br/>` : ''}
    Shipping ${order.shippingPaise ? inr(order.shippingPaise) : 'Free'}<br/>
    Taxable value ${inr(tax.taxable)}<br/>
    CGST ${inr(tax.cgst)} · SGST ${inr(tax.sgst)}<br/>
    <strong style="font-size:16px">Total paid ${inr(order.totalPaise)}</strong>
  </div>
  <div class="foot">
    ${store.gstin ? `<p>GSTIN ${escapeHtml(store.gstin)}</p>` : ''}
    ${store.supportEmail ? `<p>${escapeHtml(store.supportEmail)}</p>` : ''}
    ${store.supportPhone ? `<p>${escapeHtml(store.supportPhone)}</p>` : ''}
    <p>Prices are GST-inclusive. This is a computer-generated invoice and does not require a signature.</p>
  </div>
</body></html>`;
}

export function renderInvoicePdf(
  order: InvoiceOrder,
  store: StoreBits,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const paidOn = order.paidAt
      ? order.paidAt.toLocaleString('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
        })
      : order.createdAt.toLocaleString('en-IN', {
          dateStyle: 'medium',
          timeStyle: 'short',
        });

    const billLines = [
      order.shippingName,
      order.shippingLine1,
      order.shippingLine2,
      [order.shippingCity, order.shippingState, order.shippingPincode]
        .filter(Boolean)
        .join(', '),
    ].filter(Boolean) as string[];

    const tax = taxBreakup(order.items);

    doc
      .fillColor('#888888')
      .fontSize(9)
      .text('YYEKAH  ·  TAX INVOICE', { characterSpacing: 1.5 });
    doc.moveDown(0.6);
    doc.fillColor('#1a1512').fontSize(22).text('Invoice');
    doc
      .fontSize(11)
      .fillColor('#555555')
      .text(`Order ${order.orderNumber}`);

    doc.moveDown(1);
    const leftX = doc.page.margins.left;
    const colW =
      (doc.page.width - doc.page.margins.left - doc.page.margins.right - 16) / 2;
    const topY = doc.y;

    doc.rect(leftX, topY, colW, 100).fillAndStroke('#faf6f0', '#e8e0d8');
    doc.fillColor('#888888').fontSize(8).text('BILL TO', leftX + 10, topY + 10);
    doc.fillColor('#1a1512').fontSize(10);
    let by = topY + 24;
    if (billLines.length) {
      for (const line of billLines) {
        doc.text(line, leftX + 10, by, { width: colW - 20 });
        by = doc.y + 2;
      }
    } else {
      doc.text(order.email, leftX + 10, by, { width: colW - 20 });
    }

    const rightX = leftX + colW + 16;
    doc.rect(rightX, topY, colW, 100).fillAndStroke('#faf6f0', '#e8e0d8');
    doc.fillColor('#888888').fontSize(8).text('PAYMENT', rightX + 10, topY + 10);
    doc.fillColor('#1a1512').fontSize(10);
    const payLines = [
      `Status: ${order.status.replace(/_/g, ' ')}`,
      `Method: ${paymentLabel(order.paymentMethod)}`,
      `Paid on: ${paidOn}`,
      ...(order.razorpayPaymentId ? [`Ref: ${order.razorpayPaymentId}`] : []),
      `Email: ${order.email}`,
      ...(order.phone ? [`Phone: ${order.phone}`] : []),
    ];
    let py = topY + 24;
    for (const line of payLines) {
      doc.text(line, rightX + 10, py, { width: colW - 20 });
      py = doc.y + 2;
    }

    doc.y = topY + 112;
    doc.moveDown(0.5);

    const tableLeft = leftX;
    const usable =
      doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const cols = {
      item: tableLeft,
      size: tableLeft + usable * 0.42,
      qty: tableLeft + usable * 0.55,
      rate: tableLeft + usable * 0.68,
      amount: tableLeft + usable * 0.84,
    };

    doc.fillColor('#888888').fontSize(8);
    doc.text('ITEM', cols.item, doc.y);
    doc.text('SIZE', cols.size, doc.y);
    doc.text('QTY', cols.qty, doc.y);
    doc.text('RATE', cols.rate, doc.y);
    doc.text('AMOUNT', cols.amount, doc.y);
    doc
      .moveTo(tableLeft, doc.y + 14)
      .lineTo(tableLeft + usable, doc.y + 14)
      .strokeColor('#e8e0d8')
      .stroke();
    doc.moveDown(1.1);

    doc.fillColor('#1a1512').fontSize(10);
    for (const item of order.items) {
      const rowY = doc.y;
      const label = item.hsnCode
        ? `${item.productName}\nHSN ${item.hsnCode}`
        : item.productName;
      doc.text(label, cols.item, rowY, {
        width: usable * 0.4,
      });
      const afterName = doc.y;
      doc.text(item.size, cols.size, rowY, { width: usable * 0.12 });
      doc.text(String(item.quantity), cols.qty, rowY, { width: usable * 0.1 });
      doc.text(inr(item.unitPaise), cols.rate, rowY, { width: usable * 0.14 });
      doc.text(inr(item.unitPaise * item.quantity), cols.amount, rowY, {
        width: usable * 0.16,
      });
      doc.y = Math.max(afterName, rowY + 16) + 4;
      if (doc.y > doc.page.height - 120) {
        doc.addPage();
      }
    }

    doc.moveDown(0.8);
    const totalsX = tableLeft + usable * 0.55;
    doc.fontSize(10).fillColor('#555555');
    doc.text(`Subtotal  ${inr(order.subtotalPaise)}`, totalsX, doc.y, {
      width: usable * 0.45,
      align: 'right',
    });
    if (order.discountPaise) {
      doc.text(
        `Discount${order.couponCode ? ` (${order.couponCode})` : ''}  -${inr(order.discountPaise)}`,
        totalsX,
        doc.y + 2,
        { width: usable * 0.45, align: 'right' },
      );
    }
    doc.text(
      `Shipping  ${order.shippingPaise ? inr(order.shippingPaise) : 'Free'}`,
      totalsX,
      doc.y + 2,
      { width: usable * 0.45, align: 'right' },
    );
    doc.text(`Taxable value  ${inr(tax.taxable)}`, totalsX, doc.y + 2, {
      width: usable * 0.45,
      align: 'right',
    });
    doc.text(`CGST  ${inr(tax.cgst)}`, totalsX, doc.y + 2, {
      width: usable * 0.45,
      align: 'right',
    });
    doc.text(`SGST  ${inr(tax.sgst)}`, totalsX, doc.y + 2, {
      width: usable * 0.45,
      align: 'right',
    });
    doc
      .fontSize(12)
      .fillColor('#1a1512')
      .text(`Total paid  ${inr(order.totalPaise)}`, totalsX, doc.y + 6, {
        width: usable * 0.45,
        align: 'right',
      });

    doc.moveDown(2);
    doc
      .moveTo(tableLeft, doc.y)
      .lineTo(tableLeft + usable, doc.y)
      .strokeColor('#e8e0d8')
      .stroke();
    doc.moveDown(0.8);
    doc.fillColor('#666666').fontSize(9);
    if (store.gstin) doc.text(`GSTIN ${store.gstin}`);
    if (store.supportEmail) doc.text(store.supportEmail);
    if (store.supportPhone) doc.text(store.supportPhone);
    doc.text(
      'Prices are GST-inclusive. Computer-generated invoice — no signature required.',
    );

    doc.end();
  });
}
