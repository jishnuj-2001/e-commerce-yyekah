import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { CUSTOMER_IMAGE_MAX_COUNT } from './customer-upload';

function extraHosts(config?: ConfigService): string[] {
  const hosts: string[] = [];
  const cdn = config?.get<string>('MEDIA_CDN_DOMAIN')?.trim();
  if (cdn) hosts.push(cdn.replace(/^https?:\/\//i, '').split('/')[0]);
  const extra = (config?.get<string>('MEDIA_URL_HOSTS') || '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  hosts.push(...extra);
  return hosts;
}

export function isAllowedMediaUrl(
  raw: string,
  config?: ConfigService,
): boolean {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  const host = u.hostname.toLowerCase();
  if (host === 'assets.yyekah.com') return true;
  if (/^assets\.[a-z0-9-]+\.yyekah\.com$/.test(host)) return true;
  if (host.endsWith('.cloudfront.net')) return true;
  return extraHosts(config).includes(host);
}

export function assertAllowedMediaUrl(
  raw: string,
  config?: ConfigService,
): string {
  const url = raw.trim();
  if (!url || url.length > 2000) {
    throw new BadRequestException('Image URL is too long');
  }
  if (!isAllowedMediaUrl(url, config)) {
    throw new BadRequestException(
      'Image must be uploaded to YYEKAH media (https CDN URL)',
    );
  }
  return url;
}

export function normalizeCustomerImageAttachments(
  raw:
    | {
        name?: string;
        contentType?: string;
        url?: string;
        dataUrl?: string;
      }[]
    | undefined,
  config?: ConfigService,
): { name: string; contentType: string; url: string }[] {
  return (raw ?? []).slice(0, CUSTOMER_IMAGE_MAX_COUNT).map((a) => {
    const candidate = (a.url || a.dataUrl || '').trim();
    if (!candidate) {
      throw new BadRequestException('Photo URL is required');
    }
    if (/^data:/i.test(candidate)) {
      throw new BadRequestException(
        'Upload the photo first — data URLs are not allowed',
      );
    }
    const url = assertAllowedMediaUrl(candidate, config);
    const contentType = (a.contentType || '').slice(0, 80);
    if (contentType && !contentType.toLowerCase().startsWith('image/')) {
      throw new BadRequestException('Only image attachments are allowed');
    }
    return {
      name: (a.name || 'photo').slice(0, 120),
      contentType: contentType || 'image/jpeg',
      url,
    };
  });
}
