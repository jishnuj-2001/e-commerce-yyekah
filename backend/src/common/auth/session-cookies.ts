import type { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';

export const CUSTOMER_ACCESS_COOKIE = 'yyekah_customer_access';
export const CUSTOMER_REFRESH_COOKIE = 'yyekah_customer_refresh';
export const STAFF_ACCESS_COOKIE = 'yyekah_staff_access';
export const STAFF_REFRESH_COOKIE = 'yyekah_staff_refresh';

const COOKIE_PATHS = ['/', '/api'] as const;

type AuthCookieOptions = CookieOptions & { partitioned?: boolean };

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

export function baseCookieOptions(
  config: ConfigService,
  path: string = '/',
): AuthCookieOptions {
  const nodeProd =
    (config.get<string>('NODE_ENV') || '').trim().toLowerCase() ===
    'production';
  const secureFlag = config.get<string>('COOKIE_SECURE') === 'true';
  const raw = (config.get<string>('COOKIE_SAMESITE') || 'lax')
    .trim()
    .toLowerCase();
  const wantsNone = raw === 'none';
  // SameSite=None is dropped unless Secure. Local HTTP nest must stay Lax.
  const canSecureNone = nodeProd || secureFlag;
  const sameSite: CookieOptions['sameSite'] = wantsNone
    ? canSecureNone
      ? 'none'
      : 'lax'
    : raw === 'strict' || raw === 'lax'
      ? raw
      : 'lax';
  const secure = sameSite === 'none' ? true : nodeProd || secureFlag;
  return {
    httpOnly: true,
    secure,
    sameSite,
    path,
    ...(sameSite === 'none' ? { partitioned: true } : {}),
  };
}

function writeAuthCookie(
  res: Response,
  config: ConfigService,
  name: string,
  value: string,
  maxAge: number,
) {
  res.cookie(name, value, { ...baseCookieOptions(config, '/'), maxAge });
}

function clearAuthCookie(res: Response, config: ConfigService, name: string) {
  const template = baseCookieOptions(config, '/');
  for (const path of COOKIE_PATHS) {
    res.clearCookie(name, { ...template, path });
    res.clearCookie(name, { ...template, path, partitioned: true });
    res.clearCookie(name, { ...template, path, partitioned: undefined });
  }
}

export function setCustomerAuthCookies(
  res: Response,
  config: ConfigService,
  tokens: { accessToken: string; refreshToken: string },
) {
  writeAuthCookie(
    res,
    config,
    CUSTOMER_ACCESS_COOKIE,
    tokens.accessToken,
    ttlToMs(config.get<string>('CUSTOMER_JWT_ACCESS_TTL') || '1h', 3_600_000),
  );
  writeAuthCookie(
    res,
    config,
    CUSTOMER_REFRESH_COOKIE,
    tokens.refreshToken,
    ttlToMs(
      config.get<string>('CUSTOMER_JWT_REFRESH_TTL') || '14d',
      1_209_600_000,
    ),
  );
}

export function clearCustomerAuthCookies(res: Response, config: ConfigService) {
  clearAuthCookie(res, config, CUSTOMER_ACCESS_COOKIE);
  clearAuthCookie(res, config, CUSTOMER_REFRESH_COOKIE);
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
  writeAuthCookie(
    res,
    config,
    STAFF_ACCESS_COOKIE,
    tokens.accessToken,
    opts?.accessMaxAgeMs ?? 3_600_000,
  );
  if (tokens.refreshToken) {
    writeAuthCookie(
      res,
      config,
      STAFF_REFRESH_COOKIE,
      tokens.refreshToken,
      opts?.refreshMaxAgeMs ?? 30 * 86_400_000,
    );
  }
}

export function clearStaffAuthCookies(res: Response, config: ConfigService) {
  clearAuthCookie(res, config, STAFF_ACCESS_COOKIE);
  clearAuthCookie(res, config, STAFF_REFRESH_COOKIE);
}

export function readStaffAccessToken(req: Request): string | undefined {
  const v = req.cookies?.[STAFF_ACCESS_COOKIE];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

export function readStaffRefreshToken(req: Request): string | undefined {
  const v = req.cookies?.[STAFF_REFRESH_COOKIE];
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}
