import type { ConfigService } from '@nestjs/config';

const LOCAL_DEV_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
];

export function parseCorsOrigins(raw: string | undefined): string[] {
  return (raw || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

/** Browser origins allowed to call the API with credentials. */
export function allowedCorsOrigins(config: ConfigService): string[] {
  const configured = parseCorsOrigins(config.get<string>('CORS_ORIGINS'));
  if (configured.length) return configured;
  const node = (config.get<string>('NODE_ENV') || process.env.NODE_ENV || '')
    .trim()
    .toLowerCase();
  if (node === 'production') return [];
  return LOCAL_DEV_ORIGINS;
}

export function originFromReferer(referer: string | undefined): string | null {
  const raw = referer?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

export function isAllowedOrigin(
  origin: string | undefined,
  allowed: string[],
): boolean {
  if (!origin) return false;
  return allowed.includes(origin);
}
