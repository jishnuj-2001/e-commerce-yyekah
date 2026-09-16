const {
  SecretsManagerClient,
  GetSecretValueCommand,
} = require('@aws-sdk/client-secrets-manager');

const secrets = new SecretsManagerClient({});
let cachedApiKey = '';

function sixDigitCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function formatOtpDisplay(code) {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function otpHtml(codeDisplay, logoUrl) {
  const logo = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="YYEKAH" width="112" height="54" style="display:block;max-width:112px;height:auto;border:0;outline:none;text-decoration:none" />`
    : `<p style="margin:0;font-family:system-ui,sans-serif;font-size:13px;font-weight:500;color:#0a0a0a">YYEKAH</p>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <title>YYEKAH</title>
</head>
<body style="margin:0;padding:0;background:#ffffff">
  <div style="display:none;max-height:0;overflow:hidden">Expires in 10 minutes.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff">
    <tr>
      <td align="center" style="padding:24px 24px 40px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff">
          <tr>
            <td style="padding:0 0 20px;border-bottom:1px solid #e5e5e5">${logo}</td>
          </tr>
          <tr>
            <td style="padding:28px 0 0;font-family:system-ui,-apple-system,sans-serif;font-size:16px;line-height:1.5;color:#0a0a0a">
              <p style="margin:8px 0 0;font-size:40px;line-height:1.2;font-weight:500;letter-spacing:0.16em;font-variant-numeric:tabular-nums;color:#0a0a0a">${escapeHtml(codeDisplay)}</p>
              <p style="margin:8px 0 0;font-size:16px;line-height:1.5;color:#737373">Expires in 10 minutes.</p>
              <p style="margin:8px 0 0;font-size:16px;line-height:1.5;color:#737373">If you did not request this code, you can ignore this email.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function nestOtp(path, email) {
  const base = (process.env.API_BASE_URL || '').replace(/\/$/, '');
  if (!base) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(`${base}/api/auth/otp/${path}`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ email }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, body };
  } catch (err) {
    console.warn(
      'create-auth-challenge nest otp',
      path,
      err && err.message ? err.message : err,
    );
    return null;
  }
}

async function brevoApiKey() {
  if (cachedApiKey) return cachedApiKey;
  const direct = (process.env.BREVO_API_KEY || '').trim();
  if (direct && direct !== 'replace-me') {
    cachedApiKey = direct;
    return cachedApiKey;
  }
  const arn = (process.env.BREVO_SECRET_ARN || '').trim();
  if (!arn) {
    throw new Error('BREVO_API_KEY / BREVO_SECRET_ARN missing on CreateAuthChallenge');
  }
  const out = await secrets.send(
    new GetSecretValueCommand({ SecretId: arn }),
  );
  const raw = out.SecretString || '';
  let key = raw;
  try {
    const parsed = JSON.parse(raw);
    key = parsed.apiKey || parsed.BREVO_API_KEY || raw;
  } catch {
    /* plain string secret */
  }
  cachedApiKey = String(key || '').trim();
  if (!cachedApiKey || cachedApiKey === 'replace-me') {
    throw new Error('Brevo apiKey is empty in secret yyekah/{env}/brevo');
  }
  const kind = cachedApiKey.toLowerCase();
  if (kind.startsWith('xsmtpsib-')) {
    throw new Error(
      'Secret holds an SMTP key (xsmtpsib-). Create a REST API key (xkeysib-) under Settings → SMTP & API → API keys. Do not tick Create MCP server API key.',
    );
  }
  return cachedApiKey;
}

/**
 * Cognito CreateAuthChallenge — 6-digit OTP via Brevo transactional API.
 * @type {import('aws-lambda').CreateAuthChallengeTriggerHandler}
 */
exports.handler = async (event) => {
  if (event.request.challengeName !== 'CUSTOM_CHALLENGE') {
    return event;
  }

  const email = String(
    event.request.userAttributes?.email || event.request.userName || '',
  )
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    console.error('create-auth-challenge: invalid email, skip Brevo');
    return event;
  }
  const code = sixDigitCode();
  const codeDisplay = formatOtpDisplay(code);
  const from = process.env.FROM_EMAIL || 'hello@yyekah.com';
  const logoUrl =
    process.env.LOGO_URL ||
    'https://d3dkk5ij56181z.cloudfront.net/brand/logo-ink.png';

  event.response.publicChallengeParameters = { email };
  event.response.privateChallengeParameters = { answer: code };
  event.response.challengeMetadata = 'YYEKAH_EMAIL_OTP';

  const peek = await nestOtp('quota', email);
  if (
    peek &&
    peek.body &&
    peek.body.enforced &&
    Number(peek.body.remaining) === 0
  ) {
    console.warn('create-auth-challenge OTP quota reached', email);
    throw new Error('OTP_QUOTA');
  }

  const apiKey = await brevoApiKey();
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey,
    },
    body: JSON.stringify({
      sender: { name: 'YYEKAH', email: from },
      to: [{ email }],
      subject: 'Your YYEKAH code',
      htmlContent: otpHtml(codeDisplay, logoUrl),
      textContent: `Your YYEKAH code is ${code}. Expires in 10 minutes. If you did not request this code, ignore this email.`,
      tags: ['AUTH', 'EMAIL_OTP'],
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error('create-auth-challenge Brevo send failed', res.status, text);
    throw new Error(`Brevo OTP send failed (${res.status})`);
  }

  await nestOtp('sent', email);
  return event;
};
