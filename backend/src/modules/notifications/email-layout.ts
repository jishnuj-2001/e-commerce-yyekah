const BRAND = {
  page: '#ffffff',
  ink: '#0a0a0a',
  muted: '#737373',
  line: '#e5e5e5',
};

const FONT = "system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";

export type EmailLineItem = {
  productName: string;
  size: string;
  quantity: number;
  unitPaise: number;
  imageUrl?: string | null;
};

export type EmailMetaRow = { label: string; value: string; mono?: boolean };

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function escapeEmailText(s: string): string {
  return escapeHtml(s).replace(/\n/g, '<br/>');
}

export function storefrontPublicUrl(): string {
  const raw = (process.env.STOREFRONT_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  return raw || 'https://www.yyekah.com';
}

export function storefrontPath(path: string): string {
  const base = storefrontPublicUrl();
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${base}${p}`;
}

/** Path or already-absolute https URL → absolute storefront URL. */
export function absoluteStorefrontHref(pathOrUrl: string): string {
  const v = pathOrUrl.trim();
  if (v.startsWith('https://')) return v;
  return storefrontPath(v);
}

export function orderAccountUrl(orderNumber: string): string {
  return storefrontPath(
    `/account/orders/${encodeURIComponent(orderNumber)}`,
  );
}

/** @deprecated Public courier URLs are not used in customer mail. */
export function delhiveryTrackUrl(awb: string): string {
  return `https://www.delhivery.com/track/package/${encodeURIComponent(awb.trim())}`;
}

export function formatInrPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatEmailDate(d: Date | string | null | undefined): string {
  const date = d instanceof Date ? d : d ? new Date(d) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatOtpDisplay(code: string): string {
  const digits = code.replace(/\D/g, '');
  if (digits.length === 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return code.trim();
}

function httpsUrl(raw: string | null | undefined): string | null {
  const v = raw?.trim() || '';
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/** Full-width ink bar — sentence case, 16px type. */
export function emailCta(href: string, label: string): string {
  const safeHref = escapeHtml(href);
  const safeLabel = escapeHtml(label);
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:32px 0 0">
  <tr>
    <td bgcolor="${BRAND.ink}" style="background:${BRAND.ink}">
      <a href="${safeHref}" style="display:block;box-sizing:border-box;padding:16px 20px;font-family:${FONT};font-size:16px;line-height:1.25;font-weight:500;text-align:center;text-decoration:none;color:#ffffff">${safeLabel}</a>
    </td>
  </tr>
</table>`;
}

export function emailH1(text: string): string {
  return `<h1 class="yy-ink" style="margin:0 0 12px;font-family:${FONT};font-size:26px;line-height:1.25;font-weight:500;letter-spacing:0;color:${BRAND.ink}">${text}</h1>`;
}

export function emailLead(text: string): string {
  return `<p class="yy-muted" style="margin:0 0 28px;font-size:16px;line-height:1.5;color:${BRAND.muted};font-family:${FONT}">${text}</p>`;
}

export function emailNote(text: string): string {
  return `<p class="yy-muted" style="margin:16px 0 0;font-size:14px;line-height:1.5;color:${BRAND.muted};font-family:${FONT}">${text}</p>`;
}

export function emailMuted(html: string): string {
  return `<p class="yy-muted" style="margin:16px 0 0;font-size:16px;line-height:1.5;color:${BRAND.muted};font-family:${FONT}">${html}</p>`;
}

export function emailMetaTable(rows: EmailMetaRow[]): string {
  const visible = rows.filter((r) => r.value?.trim());
  if (!visible.length) return '';
  const body = visible
    .map((r, i) => {
      const border = i === 0 ? 'none' : `1px solid ${BRAND.line}`;
      const valueStyle = r.mono
        ? `font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:14px;letter-spacing:0.04em;color:${BRAND.ink}`
        : `font-family:${FONT};font-size:16px;color:${BRAND.ink}`;
      return `<tr>
    <td style="padding:10px 12px 10px 0;border-top:${border};font-family:${FONT};font-size:13px;line-height:1.4;color:${BRAND.muted};vertical-align:top;width:36%">${escapeHtml(r.label)}</td>
    <td style="padding:10px 0;border-top:${border};${valueStyle};text-align:right;vertical-align:top">${escapeHtml(r.value)}</td>
  </tr>`;
    })
    .join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 28px;border-collapse:collapse">${body}</table>`;
}

function thumbCell(
  imageUrl: string | null | undefined,
  alt: string,
  border: string,
): string {
  const src = httpsUrl(imageUrl);
  if (src) {
    return `<td width="72" valign="top" style="width:72px;padding:12px 16px 12px 0;border-top:${border}">
      <img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="56" height="72" style="display:block;width:56px;height:72px;object-fit:cover;border:0" />
    </td>`;
  }
  return `<td width="72" valign="top" style="width:72px;padding:12px 16px 12px 0;border-top:${border}">
      <table role="presentation" cellpadding="0" cellspacing="0" width="56" height="72" style="width:56px;height:72px">
        <tr><td valign="middle" align="center" style="width:56px;height:72px">
          <div style="width:8px;height:8px;background:${BRAND.ink};font-size:0;line-height:0">&nbsp;</div>
        </td></tr>
      </table>
    </td>`;
}

export function emailItemRows(items: EmailLineItem[]): string {
  if (!items.length) return '';
  const rows = items
    .map((item, i) => {
      const border = i === 0 ? 'none' : `1px solid ${BRAND.line}`;
      const name = escapeHtml(item.productName);
      const meta = [item.size, `Qty ${item.quantity}`]
        .filter((s) => s && String(s).trim())
        .join(' · ');
      const lineTotal = formatInrPaise(item.unitPaise * item.quantity);
      return `<tr>
    ${thumbCell(item.imageUrl, item.productName, border)}
    <td valign="top" style="padding:12px 8px 12px 0;border-top:${border};font-family:${FONT}">
      <p class="yy-ink" style="margin:0;font-size:16px;line-height:1.35;color:${BRAND.ink}">${name}</p>
      <p class="yy-muted" style="margin:4px 0 0;font-size:13px;line-height:1.4;color:${BRAND.muted}">${escapeHtml(meta)}</p>
    </td>
    <td valign="top" align="right" style="padding:12px 0;border-top:${border};font-family:${FONT};font-size:16px;color:${BRAND.ink};white-space:nowrap">${escapeHtml(lineTotal)}</td>
  </tr>`;
    })
    .join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 28px;border-collapse:collapse">${rows}</table>`;
}

export function emailQuote(bodyHtml: string, label = 'Reply'): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 8px">
  <tr>
    <td style="border-top:1px solid ${BRAND.line};padding:16px 0 0">
      <p class="yy-muted" style="margin:0 0 8px;font-family:${FONT};font-size:12px;line-height:1.4;color:${BRAND.muted}">${escapeHtml(label)}</p>
      <p class="yy-ink" style="margin:0;font-family:${FONT};font-size:16px;line-height:1.5;color:${BRAND.ink}">${bodyHtml}</p>
    </td>
  </tr>
</table>`;
}

export function emailOtpBody(codeDisplayHandlebars: string): string {
  return `<p class="yy-ink" style="margin:8px 0 0;font-family:${FONT};font-size:40px;line-height:1.2;font-weight:500;letter-spacing:0.16em;font-variant-numeric:tabular-nums;color:${BRAND.ink}">${codeDisplayHandlebars}</p>
<p class="yy-muted" style="margin:8px 0 0;font-family:${FONT};font-size:16px;line-height:1.5;color:${BRAND.muted}">Expires in 10 minutes.</p>
<p class="yy-muted" style="margin:8px 0 0;font-family:${FONT};font-size:16px;line-height:1.5;color:${BRAND.muted}">If you didn’t ask for this, you can ignore the email.</p>`;
}

export type CouldntShipKind = 'pack_fail' | 'short_pick';

export function couldntShipCopy(kind: CouldntShipKind): {
  headline: string;
  lead: string;
  subjectPrefix: string;
  preheader: string;
} {
  if (kind === 'short_pick') {
    return {
      headline: 'Some items couldn’t be included',
      lead: 'Missing pieces are refunded. Everything else stays on the same shipment. Finance emails when a refund is paid to your original method.',
      subjectPrefix: 'Some items couldn’t be included',
      preheader: 'A refund is open for the missing pieces.',
    };
  }
  return {
    headline: 'We couldn’t ship this parcel',
    lead: 'This pack will not leave the warehouse. A refund to your original payment method is open; Finance emails when it is paid.',
    subjectPrefix: 'We couldn’t ship',
    preheader: 'A refund is open. Finance emails when it is paid.',
  };
}

export const SUPPORT_STATUS_COPY: Record<
  string,
  { headline: string; lead: string; ctaLabel: string }
> = {
  SUPPORT_TICKET_OPENED: {
    headline: 'We opened a ticket',
    lead: 'We’ll update this email thread and your order.',
    ctaLabel: 'Open order',
  },
  SUPPORT_APPROVED: {
    headline: 'Your return is approved',
    lead: 'Pack the items. Ship using the details below.',
    ctaLabel: 'Open order',
  },
  SUPPORT_RETURN_LABEL: {
    headline: 'How to send it back',
    lead: 'Use these details when you ship. Latest status lives on your order.',
    ctaLabel: 'Open order',
  },
  SUPPORT_RECEIVED: {
    headline: 'We received your return',
    lead: 'Warehouse has the parcel. Next step is inspection / refund.',
    ctaLabel: 'Open order',
  },
  SUPPORT_REFUND_PENDING: {
    headline: 'Refund is in progress',
    lead: 'Finance will pay it to your original method. We’ll email when it is paid.',
    ctaLabel: 'Open order',
  },
  SUPPORT_REFUND_PAID: {
    headline: 'Refund sent',
    lead: 'The amount has been paid to your original payment method.',
    ctaLabel: 'Open order',
  },
  SUPPORT_REJECTED: {
    headline: 'We couldn’t proceed',
    lead: 'See the note below. You can still read the ticket on your order.',
    ctaLabel: 'Open order',
  },
  SUPPORT_RESOLVED: {
    headline: 'This ticket is closed',
    lead: 'You can still read it on the order.',
    ctaLabel: 'Open order',
  },
  SUPPORT_CLOSED: {
    headline: 'This ticket is closed',
    lead: 'You can still read it on the order.',
    ctaLabel: 'Open order',
  },
};

function defaultFooter(extraNote?: string): string {
  const home = storefrontPublicUrl();
  const account = storefrontPath('/account');
  const extra = extraNote
    ? `<p style="margin:0 0 12px;font-size:12px;line-height:1.5;color:${BRAND.muted};font-family:${FONT}">${extraNote}</p>`
    : '';
  return `${extra}<p style="margin:0;font-size:12px;line-height:1.5;color:${BRAND.muted};font-family:${FONT}">
    <a href="${escapeHtml(home)}" style="color:${BRAND.muted};text-decoration:none">yyekah.com</a>
    &nbsp;·&nbsp;
    <a href="mailto:hello@yyekah.com" style="color:${BRAND.muted};text-decoration:none">help</a>
    &nbsp;·&nbsp;
    <a href="${escapeHtml(account)}" style="color:${BRAND.muted};text-decoration:none">account</a>
  </p>`;
}

export function wrapBrandedEmail(params: {
  bodyHtml: string;
  logoUrl?: string | null;
  footerNote?: string;
  preheader?: string;
  /** OTP and all contemporary templates stay ink-on-white. */
  forceLight?: boolean;
}): string {
  const logo = params.logoUrl?.trim();
  const logoBlock = logo
    ? `<img src="${escapeHtml(logo)}" alt="YYEKAH" width="112" style="display:block;max-width:112px;height:auto;border:0" />`
    : `<p style="margin:0;font-family:${FONT};font-size:13px;font-weight:500;letter-spacing:0;color:${BRAND.ink}">YYEKAH</p>`;

  const preheader = params.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(params.preheader)}</div>`
    : '';

  const colorScheme = params.forceLight === false ? 'light dark' : 'light';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="${colorScheme}" />
  <meta name="supported-color-schemes" content="${colorScheme}" />
  <title>YYEKAH</title>
</head>
<body class="yy-bg" style="margin:0;padding:0;background:${BRAND.page}">
  ${preheader}
  <table role="presentation" class="yy-bg" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.page}">
    <tr>
      <td align="center" style="padding:24px 24px 40px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${BRAND.page}">
          <tr>
            <td style="padding:0 0 20px;border-bottom:1px solid ${BRAND.line}">${logoBlock}</td>
          </tr>
          <tr>
            <td class="yy-ink" style="padding:28px 0 0;font-family:${FONT};font-size:16px;line-height:1.5;color:${BRAND.ink}">
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td class="yy-muted" style="padding:32px 0 0;border-top:1px solid ${BRAND.line}">
              ${defaultFooter(params.footerNote)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** SES Handlebars shell — logoUrl is a template variable. */
export function sesBrandShell(
  bodyHtml: string,
  opts?: { preheader?: string; forceLight?: boolean; footerNote?: string },
): string {
  return wrapBrandedEmail({
    bodyHtml,
    logoUrl: '{{logoUrl}}',
    preheader: opts?.preheader,
    forceLight: opts?.forceLight,
    footerNote: opts?.footerNote,
  });
}

const OTP_CODE_HTML =
  '{{#if codeDisplay}}{{codeDisplay}}{{else}}{{code}}{{/if}}';

export type SesTemplateSpec = {
  id: string;
  name: string;
  subject: string;
  html: string;
  text: string;
};

export const SES_TEMPLATE_SPECS: SesTemplateSpec[] = [
  {
    id: 'OrderConfirmed',
    name: 'yyekah-order-confirmed',
    subject: 'Order confirmed · {{orderNumber}}',
    html: sesBrandShell(
      `${emailH1('Thank you — we have your order')}
       ${emailLead('We’ll pack from the warehouse and email when it leaves. Courier SMS also goes to the delivery mobile.')}
       {{{metaHtml}}}
       {{{itemsHtml}}}
       {{{shipToHtml}}}
       ${emailCta('{{ctaHref}}', 'View order')}
       ${emailNote('Invoice is on the order page')}`,
      { preheader: '{{preheader}}' },
    ),
    text: 'Order confirmed {{orderNumber}} · ₹{{totalInr}}. View: {{ctaHref}}',
  },
  {
    id: 'OrderCancelled',
    name: 'yyekah-order-cancelled',
    subject: 'Cancelled · {{orderNumber}}',
    html: sesBrandShell(
      `${emailH1('This order is cancelled')}
       ${emailLead('If you paid, a refund is opened; Finance emails when it is paid to the original method.')}
       {{{metaHtml}}}
       ${emailCta('{{ctaHref}}', 'View order')}`,
      { preheader: '{{preheader}}' },
    ),
    text: 'Cancelled {{orderNumber}}. View: {{ctaHref}}',
  },
  {
    id: 'OrderShipped',
    name: 'yyekah-order-shipped',
    subject: 'On the way · {{orderNumber}}',
    html: sesBrandShell(
      `${emailH1('Your order is on the way')}
       ${emailLead('Packed and handed to Delhivery. Latest status lives on your order — we don’t send you to the courier site.')}
       {{{metaHtml}}}
       ${emailCta('{{ctaHref}}', 'View shipping status')}`,
      { preheader: '{{preheader}}' },
    ),
    text: 'On the way {{orderNumber}}. AWB {{awb}}. View: {{ctaHref}}',
  },
  {
    id: 'OrderCouldntShip',
    name: 'yyekah-order-couldnt-ship',
    subject: '{{subject}}',
    html: sesBrandShell(
      `${emailH1('{{headline}}')}
       ${emailLead('{{lead}}')}
       {{{metaHtml}}}
       {{{itemsHtml}}}
       ${emailCta('{{ctaHref}}', 'View order')}`,
      { preheader: '{{preheader}}' },
    ),
    text: '{{headline}} {{orderNumber}}. View: {{ctaHref}}',
  },
  {
    id: 'AuthOtp',
    name: 'yyekah-auth-otp',
    subject: 'Your YYEKAH code',
    html: sesBrandShell(emailOtpBody(OTP_CODE_HTML), {
      preheader: 'Expires in 10 minutes.',
      forceLight: true,
    }),
    text: 'Your YYEKAH code is {{code}}. Expires in 10 minutes. If you didn’t ask for this, ignore this email.',
  },
  {
    id: 'EmailOtp',
    name: 'yyekah-email-otp',
    subject: 'Your YYEKAH code',
    html: sesBrandShell(emailOtpBody(OTP_CODE_HTML), {
      preheader: 'Expires in 10 minutes.',
      forceLight: true,
    }),
    text: 'Your YYEKAH code is {{code}}. Expires in 10 minutes. If you didn’t ask for this, ignore this email.',
  },
  {
    id: 'SupportReply',
    name: 'yyekah-support-reply',
    subject: 'Re: {{ticketNumber}} · Order {{orderNumber}}',
    html: sesBrandShell(
      `${emailH1('A reply on your ticket')}
       {{{metaHtml}}}
       {{{quoteHtml}}}
       {{{attNoteHtml}}}
       ${emailCta('{{ctaHref}}', 'Open order')}`,
      { preheader: '{{preheader}}' },
    ),
    text: 'Support reply on {{ticketNumber}}: {{body}} View: {{ctaHref}}',
  },
  {
    id: 'SupportStatus',
    name: 'yyekah-support-status',
    subject: '{{subject}}',
    html: sesBrandShell(
      `${emailH1('{{headline}}')}
       ${emailLead('{{lead}}')}
       {{{metaHtml}}}
       {{{detailHtml}}}
       ${emailCta('{{ctaHref}}', '{{ctaLabel}}')}`,
      { preheader: '{{preheader}}' },
    ),
    text: '{{headline}} {{ticketNumber}}. {{lead}} View: {{ctaHref}}',
  },
  {
    id: 'QuestionAnswered',
    name: 'yyekah-question-answered',
    subject: 'YYEKAH replied · {{productName}}',
    html: sesBrandShell(
      `${emailH1('Your question has an answer')}
       ${emailLead('{{productName}}')}
       {{{quoteHtml}}}
       ${emailCta('{{href}}', 'View product')}`,
      { preheader: '{{preheader}}' },
    ),
    text: 'YYEKAH replied on {{productName}}: {{answerBody}} {{href}}',
  },
  {
    id: 'QuestionRejected',
    name: 'yyekah-question-rejected',
    subject: 'We could not publish your question · {{productName}}',
    html: sesBrandShell(
      `${emailH1('We couldn’t publish this')}
       ${emailLead('Q&amp;A is for fit, fabric, and care. If this is about an order you already placed, open Account → Orders.')}
       {{{quoteHtml}}}
       ${emailCta('{{ctaHref}}', 'View orders')}`,
      { preheader: '{{preheader}}' },
    ),
    text: 'We could not publish your question on {{productName}}. If this is about an order, use Account → Orders. {{ctaHref}}',
  },
];
