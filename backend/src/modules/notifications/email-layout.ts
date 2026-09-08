const BRAND = {
  cream: '#f7f3ec',
  ink: '#1a1a1a',
  terracotta: '#b08d57',
  muted: '#6b6560',
  rule: '#e5ddd0',
};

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

export function delhiveryTrackUrl(awb: string): string {
  return `https://www.delhivery.com/track/package/${encodeURIComponent(awb.trim())}`;
}

/** Outlook-safe ink rectangle button. */
export function emailCta(href: string, label: string): string {
  const safeHref = escapeHtml(href);
  const safeLabel = escapeHtml(label);
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 0">
  <tr>
    <td bgcolor="${BRAND.ink}" style="background:${BRAND.ink}">
      <a href="${safeHref}" style="display:inline-block;box-sizing:border-box;padding:12px 22px;font-family:system-ui,-apple-system,sans-serif;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;text-decoration:none;color:#ffffff">${safeLabel}</a>
    </td>
  </tr>
</table>`;
}

export function emailMuted(html: string): string {
  return `<p class="yy-muted" style="margin:16px 0 0;font-size:14px;line-height:1.5;color:${BRAND.muted};font-family:system-ui,-apple-system,sans-serif">${html}</p>`;
}

export function wrapBrandedEmail(params: {
  bodyHtml: string;
  logoUrl?: string | null;
  footerNote?: string;
  preheader?: string;
}): string {
  const logo = params.logoUrl?.trim();
  const logoBlock = logo
    ? `<img src="${escapeHtml(logo)}" alt="YYEKAH" width="140" style="display:block;max-width:140px;height:auto;margin:0 auto 20px" />`
    : `<p style="margin:0 0 20px;text-align:center;letter-spacing:0.28em;font-size:12px;text-transform:uppercase;color:${BRAND.terracotta};font-family:Georgia,'Times New Roman',serif">YYEKAH</p>`;

  const footer = params.footerNote
    ? `<p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:${BRAND.muted};font-family:system-ui,-apple-system,sans-serif">${params.footerNote}</p>`
    : '';

  const preheader = params.preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(params.preheader)}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>YYEKAH</title>
  <style>
    :root { color-scheme: light dark; }
    @media (prefers-color-scheme: dark) {
      .yy-bg { background:#141210 !important; }
      .yy-card { background:#1c1a17 !important; border-color:#3a342c !important; }
      .yy-ink { color:#f3efe6 !important; }
      .yy-muted { color:#a39a8e !important; }
      .yy-quote { border-color:${BRAND.terracotta} !important; }
    }
  </style>
</head>
<body class="yy-bg" style="margin:0;padding:0;background:${BRAND.cream}">
  ${preheader}
  <table role="presentation" class="yy-bg" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.cream}">
    <tr>
      <td align="center" style="padding:32px 16px">
        <table role="presentation" class="yy-card" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid ${BRAND.rule}">
          <tr>
            <td style="padding:28px 28px 8px;text-align:center">${logoBlock}</td>
          </tr>
          <tr>
            <td class="yy-ink" style="padding:8px 28px 28px;font-family:Georgia,'Times New Roman',serif;font-size:16px;line-height:1.55;color:${BRAND.ink}">
              ${params.bodyHtml}
              ${footer}
            </td>
          </tr>
          <tr>
            <td class="yy-muted" style="padding:0 28px 24px;font-family:system-ui,-apple-system,sans-serif;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:${BRAND.muted};border-top:1px solid ${BRAND.rule}">
              <p style="margin:16px 0 0">YYEKAH · Indian slow fashion · yyekah.com</p>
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
export function sesBrandShell(bodyHtml: string): string {
  return wrapBrandedEmail({
    bodyHtml,
    logoUrl: '{{logoUrl}}',
  });
}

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
      `<p style="margin:0 0 12px">Thank you for your order.</p>
       <p style="margin:0 0 12px"><strong>{{orderNumber}}</strong> · ₹{{totalInr}}</p>
       <p class="yy-muted" style="margin:0;font-size:14px;color:${BRAND.muted};font-family:system-ui,-apple-system,sans-serif">We’ll prepare your shipment and email when it is on the way. Courier updates also go to your delivery mobile.</p>
       ${emailCta('{{ctaHref}}', 'View order')}`,
    ),
    text: 'Order confirmed {{orderNumber}} · ₹{{totalInr}}. View: {{ctaHref}}',
  },
  {
    id: 'OrderCancelled',
    name: 'yyekah-order-cancelled',
    subject: 'Cancelled · {{orderNumber}}',
    html: sesBrandShell(
      `<p style="margin:0 0 12px">Order <strong>{{orderNumber}}</strong> has been cancelled.</p>
       <p class="yy-muted" style="margin:0;font-size:14px;color:${BRAND.muted};font-family:system-ui,-apple-system,sans-serif">If a refund is due, Finance will email you when it is paid.</p>
       ${emailCta('{{ctaHref}}', 'View order')}`,
    ),
    text: 'Cancelled {{orderNumber}}. View: {{ctaHref}}',
  },
  {
    id: 'OrderShipped',
    name: 'yyekah-order-shipped',
    subject: 'On the way · {{orderNumber}}',
    html: sesBrandShell(
      `<p style="margin:0 0 12px">Your order <strong>{{orderNumber}}</strong> is on its way.</p>
       <p style="margin:0 0 12px">{{trackingLine}}</p>
       {{{trackCta}}}
       ${emailCta('{{ctaHref}}', 'View order')}`,
    ),
    text: 'On the way {{orderNumber}}. {{trackingLine}} View: {{ctaHref}}',
  },
  {
    id: 'OrderCouldntShip',
    name: 'yyekah-order-couldnt-ship',
    subject: 'We couldn’t ship · {{orderNumber}}',
    html: sesBrandShell(
      `<p style="margin:0 0 12px">We couldn’t ship order <strong>{{orderNumber}}</strong>.</p>
       <p class="yy-muted" style="margin:0;font-size:14px;color:${BRAND.muted};font-family:system-ui,-apple-system,sans-serif">A refund has been opened. Finance will email you when it is paid to your original payment method.</p>
       ${emailCta('{{ctaHref}}', 'View order')}`,
    ),
    text: 'We could not ship {{orderNumber}}. A refund has been opened. View: {{ctaHref}}',
  },
  {
    id: 'AuthOtp',
    name: 'yyekah-auth-otp',
    subject: 'Your YYEKAH code',
    html: sesBrandShell(
      `<p style="margin:0 0 12px">Your sign-in code is:</p>
       <p style="margin:0;font-size:32px;letter-spacing:0.28em;font-family:system-ui,-apple-system,sans-serif"><strong>{{code}}</strong></p>
       <p class="yy-muted" style="margin:16px 0 0;font-size:14px;color:${BRAND.muted};font-family:system-ui,-apple-system,sans-serif">Valid for 10 minutes. If you did not request this, ignore the email.</p>`,
    ),
    text: 'Your YYEKAH code is {{code}} (valid 10 minutes).',
  },
  {
    id: 'EmailOtp',
    name: 'yyekah-email-otp',
    subject: 'Your YYEKAH code',
    html: sesBrandShell(
      `<p style="margin:0 0 12px">Your sign-in code is:</p>
       <p style="margin:0;font-size:32px;letter-spacing:0.28em;font-family:system-ui,-apple-system,sans-serif"><strong>{{code}}</strong></p>
       <p class="yy-muted" style="margin:16px 0 0;font-size:14px;color:${BRAND.muted};font-family:system-ui,-apple-system,sans-serif">Valid for 10 minutes. If you did not request this, ignore the email.</p>`,
    ),
    text: 'Your YYEKAH code is {{code}} (valid 10 minutes).',
  },
  {
    id: 'SupportReply',
    name: 'yyekah-support-reply',
    subject: 'Re: {{ticketNumber}} · Order {{orderNumber}}',
    html: sesBrandShell(
      `<p style="margin:0 0 12px">YYEKAH Support replied on ticket <strong>{{ticketNumber}}</strong> (order {{orderNumber}}):</p>
       <blockquote class="yy-quote" style="margin:0;border-left:3px solid ${BRAND.terracotta};padding-left:12px">{{body}}</blockquote>
       ${emailCta('{{ctaHref}}', 'Open your order')}`,
    ),
    text: 'Support reply on {{ticketNumber}}: {{body}} View: {{ctaHref}}',
  },
  {
    id: 'SupportStatus',
    name: 'yyekah-support-status',
    subject: 'Update · {{ticketNumber}}',
    html: sesBrandShell(
      `<p style="margin:0 0 12px">Update on ticket <strong>{{ticketNumber}}</strong> (order {{orderNumber}}):</p>
       <p style="margin:0">{{summary}}</p>
       ${emailCta('{{ctaHref}}', 'Open your order')}`,
    ),
    text: '{{summary}} View: {{ctaHref}}',
  },
  {
    id: 'QuestionAnswered',
    name: 'yyekah-question-answered',
    subject: 'YYEKAH replied · {{productName}}',
    html: sesBrandShell(
      `<p style="margin:0 0 12px">YYEKAH {{verb}} <strong>{{productName}}</strong>.</p>
       <p class="yy-muted" style="margin:0 0 8px;font-size:14px;color:${BRAND.muted};font-family:system-ui,-apple-system,sans-serif">{{questionBody}}</p>
       <blockquote class="yy-quote" style="margin:0;border-left:3px solid ${BRAND.terracotta};padding-left:12px">{{answerBody}}</blockquote>
       ${emailCta('{{href}}', 'View product')}`,
    ),
    text: 'YYEKAH replied on {{productName}}: {{answerBody}} {{href}}',
  },
  {
    id: 'QuestionRejected',
    name: 'yyekah-question-rejected',
    subject: 'We could not publish your question · {{productName}}',
    html: sesBrandShell(
      `<p style="margin:0 0 12px">We could not publish your question on <strong>{{productName}}</strong>.</p>
       <p class="yy-muted" style="margin:0 0 12px;font-size:14px;color:${BRAND.muted};font-family:system-ui,-apple-system,sans-serif">{{questionBody}}</p>
       <p style="margin:0">Product Q&amp;A is for fit, fabric, and care. If this is about an order you already placed, open Account → Orders.</p>
       ${emailCta('{{ctaHref}}', 'View orders')}`,
    ),
    text: 'We could not publish your question on {{productName}}. If this is about an order, use Account → Orders. {{ctaHref}}',
  },
];
