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
  if (raw) return raw;
  const env = (process.env.ENV_NAME || process.env.NODE_ENV || '').toLowerCase();
  if (env === 'dev' || env === 'development') return 'https://dev.yyekah.com';
  return 'https://www.yyekah.com';
}

export function storefrontPath(path: string): string {
  const base = storefrontPublicUrl();
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${base}${p}`;
}

export function apiPublicUrl(): string {
  const raw = (
    process.env.API_PUBLIC_URL ||
    process.env.API_BASE_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');
  if (raw) return raw;
  const sf = storefrontPublicUrl();
  if (sf.includes('www.yyekah.com')) return 'https://api.yyekah.com';
  if (sf.includes('dev.yyekah.com')) return 'https://api.dev.yyekah.com';
  return 'http://localhost:4000';
}

export function apiPath(path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  const suffix = p.startsWith('/api/') ? p : `/api${p}`;
  return `${apiPublicUrl()}${suffix}`;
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

export function accountTicketUrl(ticketId: string): string {
  return storefrontPath(
    `/account?tab=support&ticket=${encodeURIComponent(ticketId)}`,
  );
}

/** @deprecated Public courier URLs are not used in customer mail. */
export function delhiveryTrackUrl(awb: string): string {
  return `https://www.delhivery.com/track-v2/package/${encodeURIComponent(awb.trim())}`;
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

export function emailOtpBody(code: string): string {
  const digits = code.replace(/\D/g, '') || code.trim();
  const safe = escapeEmailText(digits);
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:8px 0 0">
  <tr>
    <td style="padding:4px 0 0">
      <p class="yy-muted" style="margin:0 0 10px;font-family:${FONT};font-size:14px;line-height:1.4;color:${BRAND.muted}">Tap the code to select, then copy</p>
      <code id="yyekah-otp" style="display:inline-block;padding:14px 18px;border:1px solid ${BRAND.line};font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:36px;line-height:1.2;font-weight:500;letter-spacing:0.22em;color:${BRAND.ink};-webkit-user-select:all;user-select:all">${safe}</code>
    </td>
  </tr>
</table>
<p class="yy-muted" style="margin:16px 0 0;font-family:${FONT};font-size:16px;line-height:1.5;color:${BRAND.muted}">Expires in 10 minutes.</p>
<p class="yy-muted" style="margin:8px 0 0;font-family:${FONT};font-size:16px;line-height:1.5;color:${BRAND.muted}">If you did not request this code, you can ignore this email.</p>`;
}

export type CouldntShipKind = 'pack_fail' | 'short_pick';

export const ORDER_EMAIL_COPY = {
  confirmedH1: 'Thank you — we have your order',
  confirmedLead:
    'We will pack it at the warehouse and email you when it ships and when it is delivered. The courier may also send an SMS to the delivery number.',
  confirmedNote: 'The invoice is available on your order page.',
  cancelledH1: 'This order is cancelled',
  cancelledLead:
    'If you paid, a refund has been started to your original payment method. Follow status on your order page.',
  shippedH1: 'Your order is on the way',
  shippedLead:
    'Your parcel has been collected by the courier. You can follow delivery on your order page.',
  shippedCta: 'Track your order',
  shippedPreheaderFallback: 'Track delivery on your order page.',
  deliveredH1: 'Your order was delivered',
  deliveredLead:
    'If something does not look right, start a return from your order page within the return window.',
  deliveredCta: 'View order',
  deliveredPreheaderFallback: 'Your order was delivered.',
  questionRejectedH1: 'We could not publish this',
  questionRejectedLead:
    'Product questions are for fit, fabric, and care. For an order you have already placed, use Account → Orders.',
  rtoLead:
    'This parcel was returned to us. A refund to your original payment method is underway. Follow status on your order page.',
} as const;

export function couldntShipCopy(kind: CouldntShipKind): {
  headline: string;
  lead: string;
  subjectPrefix: string;
  preheader: string;
} {
  if (kind === 'short_pick') {
    return {
      headline: 'Some items could not be included',
      lead: 'The missing pieces will be refunded to your original payment method. The rest of your order is still shipping. Follow refund status on your order page.',
      subjectPrefix: 'Some items could not be included',
      preheader: 'A refund has been started for the missing pieces.',
    };
  }
  return {
    headline: 'This parcel could not be shipped',
    lead: 'This pack will not leave the warehouse. A refund to your original payment method is underway. Follow status on your order page.',
    subjectPrefix: 'We could not ship',
    preheader: 'A refund has been started. Follow status on your order page.',
  };
}

export const SUPPORT_STATUS_COPY: Record<
  string,
  { headline: string; lead: string; ctaLabel: string }
> = {
  SUPPORT_TICKET_OPENED: {
    headline: 'We opened a ticket',
    lead: 'We will update you by email and on your order page.',
    ctaLabel: 'View order',
  },
  SUPPORT_APPROVED: {
    headline: 'Your return is approved',
    lead: 'Please pack the items and ship them using the details below.',
    ctaLabel: 'View order',
  },
  SUPPORT_RETURN_LABEL: {
    headline: 'How to send it back',
    lead: 'Use the details below when you ship the return. You can follow progress on your order page.',
    ctaLabel: 'View order',
  },
  SUPPORT_RECEIVED: {
    headline: 'We received your return',
    lead: 'We have the parcel. Next we will inspect it and process any refund.',
    ctaLabel: 'View order',
  },
  SUPPORT_REFUND_PENDING: {
    headline: 'Your refund is in progress',
    lead: 'It will be paid to your original payment method. Follow status on your order page.',
    ctaLabel: 'View order',
  },
  SUPPORT_REFUND_PAID: {
    headline: 'Refund sent',
    lead: 'The amount has been paid to your original payment method.',
    ctaLabel: 'View order',
  },
  SUPPORT_REJECTED: {
    headline: 'We could not proceed',
    lead: 'Please see the note below. Full details remain on your account.',
    ctaLabel: 'View order',
  },
  SUPPORT_RESOLVED: {
    headline: 'This ticket is closed',
    lead: 'You can still view it on your order page.',
    ctaLabel: 'View order',
  },
  SUPPORT_CLOSED: {
    headline: 'This ticket is closed',
    lead: 'You can still view it on your order page.',
    ctaLabel: 'View order',
  },
};

export function unsubscribeLandingHtml(params: {
  ok: boolean;
  logoUrl?: string | null;
}): string {
  const title = params.ok
    ? 'Unsubscribed from YYEKAH offers'
    : 'Unsubscribe link invalid';
  const body = params.ok
    ? 'You will no longer receive YYEKAH offers and collection emails. Order, support, and sign-in codes are unchanged.'
    : 'This unsubscribe link is invalid or expired.';
  const home = storefrontPublicUrl();
  const logo = params.logoUrl?.trim();
  const logoBlock = logo
    ? `<a href="${escapeHtml(home)}" style="text-decoration:none"><img src="${escapeHtml(logo)}" alt="YYEKAH" width="112" height="54" style="display:block;max-width:112px;height:auto;border:0;outline:none" /></a>`
    : `<p style="margin:0;font-family:${FONT};font-size:13px;font-weight:500;color:${BRAND.ink}">YYEKAH</p>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.page};color:${BRAND.ink}">
  <main style="max-width:32rem;margin:4rem auto;padding:0 1.5rem;font-family:${FONT}">
    ${logoBlock}
    <h1 style="margin:28px 0 12px;font-size:1.5rem;font-weight:500;line-height:1.25">${escapeHtml(title)}</h1>
    <p style="margin:0;line-height:1.5;color:${BRAND.muted}">${escapeHtml(body)}</p>
    <p style="margin:28px 0 0;font-size:14px;line-height:1.5">
      <a href="${escapeHtml(home)}" style="color:${BRAND.ink};text-decoration:none">Back to yyekah.com</a>
    </p>
  </main>
</body>
</html>`;
}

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
    ? `<img src="${escapeHtml(logo)}" alt="YYEKAH" width="112" height="54" style="display:block;max-width:112px;height:auto;border:0;outline:none;text-decoration:none" />`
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
