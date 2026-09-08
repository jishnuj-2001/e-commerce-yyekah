import type { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';

export const CUSTOMER_ACCESS_COOKIE = 'yyekah_customer_access';
export const CUSTOMER_REFRESH_COOKIE = 'yyekah_customer_refresh';
export const STAFF_ACCESS_COOKIE = 'yyekah_staff_access';
export const STAFF_REFRESH_COOKIE = 'yyekah_staff_refresh';

/** Parse JWT-style TTL strings (e.g. 1h, 90d) to milliseconds for maxAge. */
export function ttlToMs(ttl: string, fallbackMs: number): number {
  const m = ttl.trim().match(/^(\d+)([smhd])$/i);
  if (!m) return fallbackMs;
  const n = parseInt(m[1], 10);
  switch (m[2].toLowerCase()) {
    case 's':
      return n * 1000;
    case 'm':
      return n * 60_000;
    case 'h':
      return n * 3_600_000;
    case 'd':
      return n * 86_400_000;
    default:
      return fallbackMs;
  }
}

export function baseCookieOptions(config: ConfigService): CookieOptions {
  const secure =
    config.get<string>('NODE_ENV') === 'production' ||
    config.get<string>('COOKIE_SECURE') === 'true';
  const raw = (config.get<string>('COOKIE_SAMESITE') || 'lax')
    .trim()
    .toLowerCase();
  const sameSite: CookieOptions['sameSite'] =
    raw === 'none' || raw === 'strict' || raw === 'lax' ? raw : 'lax';
  // Browsers require Secure when SameSite=None (cross-site CloudFront UIs → API).
  return {
    httpOnly: true,
    secure: sameSite === 'none' ? true : secure,
    sameSite,
    path: '/api',
  };
}

export function setCustomerAuthCookies(
  res: Response,
  config: ConfigService,
  tokens: { accessToken: string; refreshToken: string },
) {
  const base = baseCookieOptions(config);
  res.cookie(CUSTOMER_ACCESS_COOKIE, tokens.accessToken, {
    ...base,
    maxAge: ttlToMs(
      config.get<string>('CUSTOMER_JWT_ACCESS_TTL') || '1h',
      3_600_000,
    ),
  });
  res.cookie(CUSTOMER_REFRESH_COOKIE, tokens.refreshToken, {
    ...base,
    maxAge: ttlToMs(
      config.get<string>('CUSTOMER_JWT_REFRESH_TTL') || '14d',
      1_209_600_000,
    ),
  });
}

export function clearCustomerAuthCookies(res: Response, config: ConfigService) {
  const base = baseCookieOptions(config);
  res.clearCookie(CUSTOMER_ACCESS_COOKIE, base);
  res.clearCookie(CUSTOMER_REFRESH_COOKIE, base);
}

export function readCustomerAccessToken(req: Request): string | undefined {
  const v = req.cookies?.[CUSTOMER_ACCESS_COOKIE];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

export function readCustomerRefreshToken(req: Request): string | undefined {
  const v = req.cookies?.[CUSTOMER_REFRESH_COOKIE];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

export function setStaffAuthCookies(
  res: Response,
  config: ConfigService,
  tokens: { accessToken: string; refreshToken?: string | null },
  opts?: { accessMaxAgeMs?: number; refreshMaxAgeMs?: number },
) {
  const base = baseCookieOptions(config);
  res.cookie(STAFF_ACCESS_COOKIE, tokens.accessToken, {
    ...base,
    maxAge: opts?.accessMaxAgeMs ?? 3_600_000,
  });
  if (tokens.refreshToken) {
    res.cookie(STAFF_REFRESH_COOKIE, tokens.refreshToken, {
      ...base,
      maxAge: opts?.refreshMaxAgeMs ?? 30 * 86_400_000,
    });
  }
}

export function clearStaffAuthCookies(res: Response, config: ConfigService) {
  const base = baseCookieOptions(config);
  res.clearCookie(STAFF_ACCESS_COOKIE, base);
  res.clearCookie(STAFF_REFRESH_COOKIE, base);
}

export function readStaffAccessToken(req: Request): string | undefined {
  const v = req.cookies?.[STAFF_ACCESS_COOKIE];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

export function readStaffRefreshToken(req: Request): string | undefined {
  const v = req.cookies?.[STAFF_REFRESH_COOKIE];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}
