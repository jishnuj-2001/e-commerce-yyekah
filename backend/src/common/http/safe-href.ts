const YYEKAH_HOST = /(^|\.)yyekah\.com$/i;

/** Relative path or https://*.yyekah.com — never javascript: / protocol-relative. */
export function safeStorefrontHref(
  raw: string | null | undefined,
  fallback = '/shop',
): string {
  const v = (raw ?? '').trim();
  if (!v) return fallback;
  if (v.startsWith('/') && !v.startsWith('//') && !v.includes('://')) {
    if (v.includes('\\')) return fallback;
    return v;
  }
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:') return fallback;
    if (!YYEKAH_HOST.test(u.hostname)) return fallback;
    const path = `${u.pathname}${u.search}${u.hash}` || '/';
    return path.startsWith('//') ? fallback : path;
  } catch {
    return fallback;
  }
}

/** Optional campaign CTA: `/path` or `https://*.yyekah.com`. Empty → null. */
export function safeCampaignHref(
  raw: string | null | undefined,
): string | null {
  const v = (raw ?? '').trim();
  if (!v || v.length > 500) return null;
  if (v.startsWith('/') && !v.startsWith('//') && !v.includes('://')) {
    if (v.includes('\\')) return null;
    return v;
  }
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:') return null;
    if (!YYEKAH_HOST.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}
