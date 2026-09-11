import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { DEFAULT_EMAIL_LOGO_URL } from '../notifications/email.constants';
import { orderAccountUrl } from '../notifications/email-layout';
import { resolveReturnAddress, type DelhiveryWarehouseFields } from './delhivery.util';

function assetPath(...parts: string[]) {
  const candidates = [
    join(__dirname, '..', '..', 'assets', ...parts),
    join(__dirname, '..', '..', '..', 'assets', ...parts),
    join(process.cwd(), 'dist', 'assets', ...parts),
    join(process.cwd(), 'src', 'assets', ...parts),
  ];
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}

/** Print-safe logo: local PNG as data URI, else CloudFront. */
export function brandLogoImgSrc(): string {
  const logoPath = assetPath('brand', 'logo-ink.png');
  if (existsSync(logoPath)) {
    try {
      const b64 = readFileSync(logoPath).toString('base64');
      if (b64) return `data:image/png;base64,${b64}`;
    } catch {
      /* fall through */
    }
  }
  const env = (process.env.EMAIL_LOGO_URL || '').trim();
  return env || DEFAULT_EMAIL_LOGO_URL;
}

export function waybillOrderQrPayload(orderNumber: string): string {
  return orderAccountUrl(orderNumber);
}

export function formatFacilityAddress(wh: DelhiveryWarehouseFields): string {
  const ret = resolveReturnAddress(wh);
  return [
    ret.line1,
    ret.line2,
    [ret.city, ret.state, ret.pincode].filter(Boolean).join(', '),
  ]
    .filter(Boolean)
    .join(', ');
}

export type LabelPaper = 'a4' | '4x6';

export function parseLabelPaper(raw?: string | null): LabelPaper {
  return raw === '4x6' ? '4x6' : 'a4';
}

export type InvoicePaper = 'a4' | 'thermal';

export function parseInvoicePaper(raw?: string | null): InvoicePaper {
  return raw === 'thermal' ? 'thermal' : 'a4';
}
