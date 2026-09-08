import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../alerts/alerts.service';

const STAFF_FOLDERS = new Set([
  'products',
  'collections',
  'brand',
  'reviews',
  'banners',
  'lookbook',
  'models',
  'editorial',
  'media',
  'invoices',
  'receipts',
  'finance',
]);

const BLOCKED_EXT = new Set([
  'exe',
  'bat',
  'cmd',
  'com',
  'js',
  'mjs',
  'msi',
  'html',
  'htm',
  'php',
  'sh',
  'dll',
  'svg',
]);

const IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

const VIDEO_MIME = new Set(['video/mp4', 'video/webm']);

const CUSTOMER_MAX_BYTES = 8 * 1024 * 1024;
const STAFF_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const STAFF_VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const CUSTOMER_PRESIGN_PER_DAY = 20;
const STAFF_PRESIGN_PER_DAY = 80;

@Injectable()
export class MediaService {
  private readonly s3: S3Client | null;
  private readonly bucket: string | undefined;
  private readonly cdn: string | undefined;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {
    this.bucket = this.config.get<string>('MEDIA_BUCKET');
    this.cdn = this.config.get<string>('MEDIA_CDN_DOMAIN');
    const region =
      this.config.get<string>('AWS_REGION') ||
      this.config.get<string>('COGNITO_REGION') ||
      'ap-south-1';
    this.s3 = this.bucket ? new S3Client({ region }) : null;
  }

  private publicUrl(key: string) {
    return this.cdn
      ? `https://${this.cdn}/${key}`
      : `https://${this.bucket}.s3.amazonaws.com/${key}`;
  }

  async list(params?: { prefix?: string; limit?: number }) {
    const prefix = (params?.prefix || 'products/').replace(/^\/+/, '');
    const limit = Math.min(200, Math.max(1, params?.limit ?? 60));

    if (!this.s3 || !this.bucket) {
      return {
        items: [] as { key: string; url: string; lastModified: string | null }[],
        mock: true as const,
        message:
          'MEDIA_BUCKET not configured — upload via presign still works locally',
      };
    }

    const res = await this.s3.send(
      new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: prefix,
        MaxKeys: limit,
      }),
    );

    const items = (res.Contents ?? [])
      .filter((o) => o.Key && !o.Key.endsWith('/'))
      .map((o) => ({
        key: o.Key as string,
        url: this.publicUrl(o.Key as string),
        lastModified: o.LastModified?.toISOString() ?? null,
      }));

    return { items, mock: false as const };
  }

  async createPresign(params: {
    contentType: string;
    folder?: string;
    filename?: string;
    contentLength?: number;
    role?: 'customer' | 'staff';
    actorId?: string | null;
  }) {
    const role = params.role ?? 'staff';
    const contentType = (params.contentType || '').trim().toLowerCase();
    const ext = (
      params.filename?.split('.').pop() ||
      contentType.split('/')[1] ||
      'bin'
    )
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    if (
      BLOCKED_EXT.has(ext) ||
      contentType.includes('javascript') ||
      contentType.includes('html') ||
      contentType.includes('svg')
    ) {
      throw new BadRequestException('That file type is not allowed');
    }

    const isImage = IMAGE_MIME.has(contentType) || contentType.startsWith('image/');
    const isVideo = VIDEO_MIME.has(contentType);
    if (role === 'customer') {
      if (!isImage || !IMAGE_MIME.has(contentType)) {
        throw new BadRequestException('Only JPEG, PNG, WebP, or GIF images are allowed');
      }
    } else if (!isImage && !isVideo) {
      throw new BadRequestException('Only images or mp4/webm video are allowed');
    }

    const maxBytes = role === 'customer'
      ? CUSTOMER_MAX_BYTES
      : isVideo
        ? STAFF_VIDEO_MAX_BYTES
        : STAFF_IMAGE_MAX_BYTES;

    if (role === 'customer' && typeof params.contentLength !== 'number') {
      throw new BadRequestException('File size is required');
    }

    if (
      typeof params.contentLength === 'number' &&
      (params.contentLength <= 0 || params.contentLength > maxBytes)
    ) {
      throw new BadRequestException(
        `File is too large (max ${Math.round(maxBytes / (1024 * 1024))}MB)`,
      );
    }

    let folder = (params.folder || (role === 'customer' ? 'reviews' : 'products'))
      .replace(/[^a-z0-9/-]/gi, '')
      .replace(/^\/+|\/+$/g, '')
      .split('/')[0];
    if (role === 'customer') folder = 'reviews';
    else if (!STAFF_FOLDERS.has(folder)) {
      throw new BadRequestException('That upload folder is not allowed');
    }

    if (params.actorId) {
      const start = new Date();
      start.setUTCHours(0, 0, 0, 0);
      const used = await this.prisma.auditEvent.count({
        where: {
          actorId: params.actorId,
          action: 'media.presign',
          createdAt: { gte: start },
        },
      });
      const quota = role === 'customer' ? CUSTOMER_PRESIGN_PER_DAY : STAFF_PRESIGN_PER_DAY;
      if (used >= quota) {
        throw new HttpException(
          'Upload quota reached for today',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      void this.audit
        .record({
          actorId: params.actorId,
          action: 'media.presign',
          entity: 'media',
          entityId: folder,
        })
        .catch(() => {});
    }

    const key = `${folder}/${randomUUID()}.${ext || 'bin'}`;

    if (!this.s3 || !this.bucket) {
      const publicUrl = this.cdn
        ? `https://${this.cdn}/${key}`
        : `https://placehold.co/800x1000?text=${encodeURIComponent(key)}`;
      return {
        key,
        publicUrl,
        uploadUrl: null as string | null,
        mock: true as const,
        maxBytes,
        message:
          'MEDIA_BUCKET missing or AWS creds unavailable — use publicUrl manually or paste an image URL',
      };
    }

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ...(typeof params.contentLength === 'number'
        ? { ContentLength: params.contentLength }
        : {}),
    });
    const uploadUrl = await getSignedUrl(this.s3, command, { expiresIn: 600 });
    return {
      key,
      publicUrl: this.publicUrl(key),
      uploadUrl,
      mock: false as const,
      maxBytes,
    };
  }

  /** Upload a buffer/string directly (e.g. generated invoice HTML). */
  async uploadObject(params: {
    key: string;
    body: Buffer | string;
    contentType: string;
  }) {
    const key = params.key.replace(/^\/+/, '');
    if (!this.s3 || !this.bucket) {
      return {
        key,
        publicUrl: null as string | null,
        mock: true as const,
      };
    }
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: params.body,
        ContentType: params.contentType,
        CacheControl: 'private, max-age=31536000',
      }),
    );
    return {
      key,
      publicUrl: this.publicUrl(key),
      mock: false as const,
    };
  }
}
