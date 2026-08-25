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
  legalEntityName?: string | null;
  registeredAddress?: string | null;
  pan?: string | null;
};

const INK = '#1A2332';
const TERRACOTTA = '#C45C3E';
const MUTED = '#6E5F54';
const LINE = '#E5DFD6';
const CREAM = '#F7F1E8';

function inr(paise: number) {
  return `₹ ${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function paymentLabel(method: string | null) {
  if (!method) return 'Prepaid';
  const m = method.toLowerCase();
  if (m === 'mock') return 'Test payment';
  if (m === 'razorpay') return 'Razorpay (UPI / Cards / Netbanking)';
  return method.charAt(0).toUpperCase() + method.slice(1);
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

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

function sellerBlock(store: StoreBits) {
  return {
    name: store.legalEntityName?.trim() || 'YYEKAH',
    address: store.registeredAddress?.trim() || '',
    gstin: store.gstin?.trim() || '',
    pan: store.pan?.trim() || '',
    email: store.supportEmail?.trim() || 'hello@yyekah.com',
    phone: store.supportPhone?.trim() || '',
  };
}

/** Kept for email / legacy HTML previews. */
export function renderInvoiceHtml(
  order: InvoiceOrder,
  store: StoreBits,
): string {
  const seller = sellerBlock(store);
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
  const invoiceNo = `INV-${order.orderNumber}`;

  const rows = order.items
    .map(
      (i, idx) =>
        `<tr>
          <td>${idx + 1}</td>
          <td>${escapeHtml(i.productName)}${i.hsnCode ? `<br/><span class="meta">HSN ${escapeHtml(i.hsnCode)}</span>` : ''}${typeof i.gstRateBps === 'number' ? `<br/><span class="meta">GST ${(i.gstRateBps / 100).toFixed(1)}%</span>` : ''}</td>
          <td>${escapeHtml(i.size)}</td>
          <td class="num">${i.quantity}</td>
          <td class="num">${inr(i.unitPaise)}</td>
          <td class="num">${inr(i.unitPaise * i.quantity)}</td>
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
<title>Tax Invoice ${escapeHtml(invoiceNo)}</title>
<style>
  :root{--ink:${INK};--terra:${TERRACOTTA};--muted:${MUTED};--line:${LINE};--cream:${CREAM}}
  body{font-family:"Segoe UI",system-ui,sans-serif;color:var(--ink);margin:0;padding:40px;background:#fff;max-width:800px}
  .brand{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid var(--ink);padding-bottom:16px;margin-bottom:20px}
  .brand h1{font-family:Georgia,"Times New Roman",serif;font-size:28px;margin:0;letter-spacing:.04em;color:var(--ink)}
  .brand .tag{font-size:10px;text-transform:uppercase;letter-spacing:.2em;color:var(--terra);margin-top:4px}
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
      <h1>YYEKAH</h1>
      <p class="tag">Clothing that feels like home</p>
      <p style="margin:10px 0 0;font-size:11px;color:var(--muted);line-height:1.5">
        ${escapeHtml(seller.name)}<br/>
        ${seller.address ? `${escapeHtml(seller.address)}<br/>` : ''}
        ${seller.gstin ? `GSTIN ${escapeHtml(seller.gstin)}` : ''}
        ${seller.pan ? `${seller.gstin ? ' · ' : ''}PAN ${escapeHtml(seller.pan)}` : ''}
      </p>
    </div>
    <div class="doc-type">
      <strong>Tax invoice</strong>
      <span>${escapeHtml(invoiceNo)}</span><br/>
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
    </div>
  </div>
  <table>
    <thead><tr><th>#</th><th>Item</th><th>Size</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div class="row"><span>Subtotal</span><span>${inr(order.subtotalPaise)}</span></div>
    ${order.discountPaise ? `<div class="row"><span>Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ''}</span><span>-${inr(order.discountPaise)}</span></div>` : ''}
    <div class="row"><span>Shipping</span><span>${order.shippingPaise ? inr(order.shippingPaise) : 'Free'}</span></div>
    <div class="row"><span>Taxable value</span><span>${inr(tax.taxable)}</span></div>
    <div class="row"><span>CGST</span><span>${inr(tax.cgst)}</span></div>
    <div class="row"><span>SGST</span><span>${inr(tax.sgst)}</span></div>
    <div class="row grand"><span>Total paid</span><span>${inr(order.totalPaise)}</span></div>
  </div>
  <div class="foot">
    <p>Prices are GST-inclusive. This is a computer-generated tax invoice and does not require a physical signature.</p>
    <p>Support: ${escapeHtml(seller.email)}${seller.phone ? ` · ${escapeHtml(seller.phone)}` : ''}</p>
    <p>YYEKAH · Indian slow fashion · Buy less. Choose better. Wear longer.</p>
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

    const seller = sellerBlock(store);
    const invoiceNo = `INV-${order.orderNumber}`;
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
    const leftX = doc.page.margins.left;
    const usable =
      doc.page.width - doc.page.margins.left - doc.page.margins.right;

    // Brand header
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(22).text('YYEKAH', leftX, 48);
    doc
      .fillColor(TERRACOTTA)
      .font('Helvetica')
      .fontSize(8)
      .text('CLOTHING THAT FEELS LIKE HOME', leftX, 74, { characterSpacing: 1.2 });

    doc
      .fillColor(TERRACOTTA)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('TAX INVOICE', leftX, 48, { width: usable, align: 'right' });
    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(9)
      .text(invoiceNo, leftX, 64, { width: usable, align: 'right' })
      .text(`Order ${order.orderNumber}`, leftX, 76, {
        width: usable,
        align: 'right',
      });

    doc
      .moveTo(leftX, 96)
      .lineTo(leftX + usable, 96)
      .lineWidth(1.5)
      .strokeColor(INK)
      .stroke();

    doc.fillColor(MUTED).fontSize(9);
    let sy = 108;
    doc.text(seller.name, leftX, sy);
    sy = doc.y + 2;
    if (seller.address) {
      doc.text(seller.address, leftX, sy, { width: usable * 0.55 });
      sy = doc.y + 2;
    }
    const taxIds = [
      seller.gstin ? `GSTIN ${seller.gstin}` : '',
      seller.pan ? `PAN ${seller.pan}` : '',
    ]
      .filter(Boolean)
      .join('  ·  ');
    if (taxIds) doc.text(taxIds, leftX, sy);

    const colW = (usable - 16) / 2;
    const topY = Math.max(doc.y + 14, 150);

    doc.rect(leftX, topY, colW, 108).fillAndStroke(CREAM, LINE);
    doc.fillColor(MUTED).fontSize(8).text('BILL / SHIP TO', leftX + 10, topY + 10);
    doc.fillColor(INK).fontSize(10);
    let by = topY + 26;
    if (billLines.length) {
      for (const line of billLines) {
        doc.text(line, leftX + 10, by, { width: colW - 20 });
        by = doc.y + 2;
      }
    } else {
      doc.text(order.email, leftX + 10, by, { width: colW - 20 });
    }

    const rightX = leftX + colW + 16;
    doc.rect(rightX, topY, colW, 108).fillAndStroke(CREAM, LINE);
    doc.fillColor(MUTED).fontSize(8).text('PAYMENT', rightX + 10, topY + 10);
    doc.fillColor(INK).fontSize(9);
    const payLines = [
      `Status: ${order.status.replace(/_/g, ' ')}`,
      `Method: ${paymentLabel(order.paymentMethod)}`,
      `Paid on: ${paidOn}`,
      ...(order.razorpayPaymentId ? [`Ref: ${order.razorpayPaymentId}`] : []),
      `Email: ${order.email}`,
      ...(order.phone ? [`Phone: ${order.phone}`] : []),
    ];
    let py = topY + 26;
    for (const line of payLines) {
      doc.text(line, rightX + 10, py, { width: colW - 20 });
      py = doc.y + 2;
    }

    doc.y = topY + 120;

    const cols = {
      idx: leftX,
      item: leftX + usable * 0.06,
      size: leftX + usable * 0.48,
      qty: leftX + usable * 0.6,
      rate: leftX + usable * 0.7,
      amount: leftX + usable * 0.84,
    };

    doc.rect(leftX, doc.y, usable, 18).fill(INK);
    const headY = doc.y + 5;
    doc.fillColor('#F7F1E8').fontSize(8).font('Helvetica-Bold');
    doc.text('#', cols.idx + 4, headY);
    doc.text('ITEM', cols.item, headY);
    doc.text('SIZE', cols.size, headY);
    doc.text('QTY', cols.qty, headY);
    doc.text('RATE', cols.rate, headY);
    doc.text('AMOUNT', cols.amount, headY);
    doc.y = headY + 16;
    doc.font('Helvetica').fillColor(INK).fontSize(9);

    order.items.forEach((item, index) => {
      if (doc.y > doc.page.height - 140) {
        doc.addPage();
        doc.y = 48;
      }
      const rowY = doc.y;
      const label = [
        item.productName,
        item.hsnCode ? `HSN ${item.hsnCode}` : '',
        typeof item.gstRateBps === 'number'
          ? `GST ${(item.gstRateBps / 100).toFixed(1)}%`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
      doc.fillColor(INK).text(String(index + 1), cols.idx + 4, rowY, {
        width: usable * 0.05,
      });
      doc.text(label, cols.item, rowY, { width: usable * 0.4 });
      const afterName = doc.y;
      doc.text(item.size, cols.size, rowY, { width: usable * 0.1 });
      doc.text(String(item.quantity), cols.qty, rowY, { width: usable * 0.08 });
      doc.text(inr(item.unitPaise), cols.rate, rowY, { width: usable * 0.12 });
      doc.text(inr(item.unitPaise * item.quantity), cols.amount, rowY, {
        width: usable * 0.16,
      });
      doc.y = Math.max(afterName, rowY + 14) + 6;
      doc
        .moveTo(leftX, doc.y - 3)
        .lineTo(leftX + usable, doc.y - 3)
        .strokeColor(LINE)
        .lineWidth(0.5)
        .stroke();
    });

    doc.moveDown(0.8);
    const totalsX = leftX + usable * 0.52;
    const totalsW = usable * 0.48;
    const row = (label: string, value: string, bold = false) => {
      doc
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(bold ? 11 : 9)
        .fillColor(bold ? INK : MUTED)
        .text(label, totalsX, doc.y, { width: totalsW * 0.55, continued: false });
      const y = doc.y - (bold ? 13 : 11);
      doc.text(value, totalsX + totalsW * 0.45, y, {
        width: totalsW * 0.55,
        align: 'right',
      });
      doc.y = y + (bold ? 16 : 14);
    };

    row('Subtotal', inr(order.subtotalPaise));
    if (order.discountPaise) {
      row(
        `Discount${order.couponCode ? ` (${order.couponCode})` : ''}`,
        `-${inr(order.discountPaise)}`,
      );
    }
    row('Shipping', order.shippingPaise ? inr(order.shippingPaise) : 'Free');
    row('Taxable value', inr(tax.taxable));
    row('CGST', inr(tax.cgst));
    row('SGST', inr(tax.sgst));
    doc
      .moveTo(totalsX, doc.y)
      .lineTo(totalsX + totalsW, doc.y)
      .strokeColor(INK)
      .lineWidth(1)
      .stroke();
    doc.moveDown(0.4);
    row('Total paid', inr(order.totalPaise), true);

    doc.moveDown(1.5);
    doc
      .moveTo(leftX, doc.y)
      .lineTo(leftX + usable, doc.y)
      .strokeColor(LINE)
      .lineWidth(0.8)
      .stroke();
    doc.moveDown(0.7);
    doc.fillColor(MUTED).font('Helvetica').fontSize(8);
    doc.text(
      'Prices are GST-inclusive. Computer-generated tax invoice — no signature required.',
      leftX,
      doc.y,
      { width: usable },
    );
    doc.text(
      `Support: ${seller.email}${seller.phone ? ` · ${seller.phone}` : ''}`,
      leftX,
      doc.y + 4,
      { width: usable },
    );
    doc
      .fillColor(TERRACOTTA)
      .text(
        'YYEKAH · Indian slow fashion · Buy less. Choose better. Wear longer.',
        leftX,
        doc.y + 4,
        { width: usable },
      );

    doc.end();
  });
}
