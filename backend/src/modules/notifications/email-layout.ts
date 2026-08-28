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

export function wrapBrandedEmail(params: {
  bodyHtml: string;
  logoUrl?: string | null;
  footerNote?: string;
}): string {
  const logo = params.logoUrl?.trim();
  const logoBlock = logo
    ? `<img src="${escapeHtml(logo)}" alt="YYEKAH" width="140" style="display:block;max-width:140px;height:auto;margin:0 auto 20px" />`
    : `<p style="margin:0 0 20px;text-align:center;letter-spacing:0.28em;font-size:12px;text-transform:uppercase;color:${BRAND.terracotta};font-family:Georgia,'Times New Roman',serif">YYEKAH</p>`;

  const footer = params.footerNote
    ? `<p style="margin:28px 0 0;font-size:12px;line-height:1.5;color:${BRAND.muted}">${escapeHtml(params.footerNote)}</p>`
    : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <style>
    :root { color-scheme: light dark; }
    @media (prefers-color-scheme: dark) {
      .yy-bg { background:#141210 !important; }
      .yy-card { background:#1c1a17 !important; border-color:#3a342c !important; }
      .yy-ink { color:#f3efe6 !important; }
      .yy-muted { color:#a39a8e !important; }
    }
  </style>
</head>
<body class="yy-bg" style="margin:0;padding:0;background:${BRAND.cream}">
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
              <p style="margin:16px 0 0">YYEKAH · Indian slow fashion</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function escapeEmailText(s: string): string {
  return escapeHtml(s).replace(/\n/g, '<br/>');
}
