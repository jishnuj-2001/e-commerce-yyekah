/**
 * Dump contemporary transactional HTML for local visual check.
 * Usage: cd backend && npx ts-node --transpile-only scripts/dump-email-templates.ts
 */
import { writeFileSync } from 'fs';
import { resolve } from 'path';
import { DEFAULT_EMAIL_LOGO_URL } from '../src/modules/notifications/email.constants';
import {
  couldntShipCopy,
  emailCta,
  emailH1,
  emailItemRows,
  emailLead,
  emailMetaTable,
  emailNote,
  emailOtpBody,
  emailQuote,
  ORDER_EMAIL_COPY,
  wrapBrandedEmail,
} from '../src/modules/notifications/email-layout';

const logoUrl = DEFAULT_EMAIL_LOGO_URL;
const ctaHref = 'https://www.yyekah.com/account/orders/YYK-24001';
const thumb = 'https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png';

const items = [
  {
    productName: 'Indigo khadi shirt',
    size: 'M',
    quantity: 1,
    unitPaise: 420000,
    imageUrl: thumb,
  },
  {
    productName: 'Sand trousers',
    size: '32',
    quantity: 1,
    unitPaise: 380000,
    imageUrl: null,
  },
];

function dump(name: string, html: string) {
  const dest = resolve(__dirname, '../..', `.tmp-email-${name}.html`);
  writeFileSync(dest, html, 'utf8');
  console.log(dest);
}

const samples: { name: string; preheader: string; forceLight?: boolean; footerNote?: string; body: string }[] = [
  {
    name: 'order-confirmed',
    preheader: 'We’re preparing YYK-24001. Total ₹8,000.00.',
    body: `${emailH1(ORDER_EMAIL_COPY.confirmedH1)}
      ${emailLead(ORDER_EMAIL_COPY.confirmedLead)}
      ${emailMetaTable([
        { label: 'Order', value: 'YYK-24001' },
        { label: 'Date', value: '9 Sept 2026' },
        { label: 'Total', value: '₹8,000.00' },
        { label: 'Payment', value: 'Prepaid' },
      ])}
      ${emailItemRows(items)}
      ${emailMetaTable([{ label: 'Ship to', value: 'Asha Rao, Bengaluru, 560001' }])}
      ${emailCta(ctaHref, 'View order')}
      ${emailNote(ORDER_EMAIL_COPY.confirmedNote)}`,
  },
  {
    name: 'order-shipped',
    preheader: 'AWB 123456789012 · track delivery on your order page.',
    body: `${emailH1(ORDER_EMAIL_COPY.shippedH1)}
      ${emailLead(ORDER_EMAIL_COPY.shippedLead)}
      ${emailMetaTable([
        { label: 'Order', value: 'YYK-24001' },
        { label: 'AWB', value: '123456789012', mono: true },
        { label: 'Pack', value: 'Pack A' },
      ])}
      ${emailCta(ctaHref, ORDER_EMAIL_COPY.shippedCta)}`,
  },
  {
    name: 'order-delivered',
    preheader: 'YYK-24001 was delivered · AWB 123456789012.',
    body: `${emailH1(ORDER_EMAIL_COPY.deliveredH1)}
      ${emailLead(ORDER_EMAIL_COPY.deliveredLead)}
      ${emailMetaTable([
        { label: 'Order', value: 'YYK-24001' },
        { label: 'AWB', value: '123456789012', mono: true },
        { label: 'Pack', value: 'Pack A' },
      ])}
      ${emailCta(ctaHref, ORDER_EMAIL_COPY.deliveredCta)}`,
  },
  {
    name: 'order-couldnt-ship-pack',
    preheader: couldntShipCopy('pack_fail').preheader,
    body: `${emailH1(couldntShipCopy('pack_fail').headline)}
      ${emailLead(couldntShipCopy('pack_fail').lead)}
      ${emailMetaTable([
        { label: 'Order', value: 'YYK-24001' },
        { label: 'Pack', value: 'Pack A' },
      ])}
      ${emailCta(ctaHref, 'View order')}`,
  },
  {
    name: 'order-couldnt-ship-short',
    preheader: couldntShipCopy('short_pick').preheader,
    body: `${emailH1(couldntShipCopy('short_pick').headline)}
      ${emailLead(couldntShipCopy('short_pick').lead)}
      ${emailMetaTable([
        { label: 'Order', value: 'YYK-24001' },
        { label: 'Pack', value: 'Pack A' },
      ])}
      ${emailItemRows([items[0]])}
      ${emailCta(ctaHref, 'View order')}`,
  },
  {
    name: 'order-cancelled',
    preheader: 'YYK-24001 is cancelled.',
    body: `${emailH1(ORDER_EMAIL_COPY.cancelledH1)}
      ${emailLead(ORDER_EMAIL_COPY.cancelledLead)}
      ${emailMetaTable([{ label: 'Order', value: 'YYK-24001' }])}
      ${emailCta(ctaHref, 'View order')}`,
  },
  {
    name: 'otp',
    preheader: 'Expires in 10 minutes.',
    forceLight: true,
    body: emailOtpBody('482193'),
  },
  {
    name: 'support-reply',
    preheader: 'A reply on YK-4001-A1B2.',
    body: `${emailH1('A reply on your ticket')}
      ${emailMetaTable([
        { label: 'Ticket', value: 'YK-4001-A1B2' },
        { label: 'Order', value: 'YYK-24001' },
      ])}
      ${emailQuote('Please share a photo of the stitching along the side seam.', 'Reply')}
      ${emailNote('2 photos attached.')}
      ${emailCta(ctaHref, 'View order')}`,
  },
  {
    name: 'support-status-return',
    preheader: 'Use the details below when you ship.',
    body: `${emailH1('How to send it back')}
      ${emailLead('Use the details below when you ship the return. You can follow progress on your order page.')}
      ${emailMetaTable([
        { label: 'Ticket', value: 'YK-4001-A1B2' },
        { label: 'Order', value: 'YYK-24001' },
      ])}
      ${emailMetaTable([
        { label: 'Reference', value: 'SELF-YK-4001-A1B2' },
        { label: 'Ship by', value: '2026-09-20' },
        { label: 'Warehouse', value: 'YYEKAH, Bengaluru 560001' },
      ])}
      ${emailCta(ctaHref, 'View order')}`,
  },
  {
    name: 'question-answered',
    preheader: 'An answer on Indigo khadi shirt.',
    body: `${emailH1('Your question has an answer')}
      ${emailLead('Indigo khadi shirt')}
      ${emailQuote('Does this run large?', 'Question')}
      ${emailQuote('It is cut true to size. Size up if you prefer a relaxed drape.', 'Answer')}
      ${emailCta('https://www.yyekah.com/products/indigo-khadi-shirt', 'View product')}`,
  },
  {
    name: 'question-rejected',
    preheader: 'We couldn’t publish your question.',
    body: `${emailH1(ORDER_EMAIL_COPY.questionRejectedH1)}
      ${emailLead(ORDER_EMAIL_COPY.questionRejectedLead)}
      ${emailQuote('Where is my parcel?', 'Question')}
      ${emailCta('https://www.yyekah.com/account?tab=orders', 'View orders')}`,
  },
  {
    name: 'announcement',
    preheader: 'New season, dyed in the sun.',
    footerNote:
      '<a href="https://www.yyekah.com/api/mail/unsubscribe?token=preview" style="color:#737373;text-decoration:none">Unsubscribe from YYEKAH offers</a>',
    body: `<div style="line-height:1.5;font-size:16px">Natural-dyed pieces are online. Quiet colour, cut to last.</div>
      ${emailCta('https://www.yyekah.com/collections/natural-dyed-indian', 'Shop the collection')}`,
  },
];

for (const s of samples) {
  dump(
    s.name,
    wrapBrandedEmail({
      bodyHtml: s.body,
      logoUrl,
      preheader: s.preheader,
      forceLight: s.forceLight,
      footerNote: s.footerNote,
    }),
  );
}

console.log(`Wrote ${samples.length} email previews.`);
