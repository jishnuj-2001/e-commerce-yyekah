import { Injectable } from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import {

  ListObjectsV2Command,

  PutObjectCommand,

  S3Client,

} from '@aws-sdk/client-s3';

import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { randomUUID } from 'crypto';



@Injectable()

export class MediaService {

  private readonly s3: S3Client | null;

  private readonly bucket: string | undefined;

  private readonly cdn: string | undefined;



  constructor(private readonly config: ConfigService) {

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

        message: 'MEDIA_BUCKET not configured — upload via presign still works locally',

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

  }) {

    const ext =

      params.filename?.split('.').pop()?.toLowerCase() ||

      params.contentType.split('/')[1] ||

      'bin';

    const folder = (params.folder || 'products').replace(/[^a-z0-9/-]/gi, '');

    const key = `${folder}/${randomUUID()}.${ext}`;



    if (!this.s3 || !this.bucket) {

      const publicUrl = this.cdn

        ? `https://${this.cdn}/${key}`

        : `https://placehold.co/800x1000?text=${encodeURIComponent(key)}`;

      return {

        key,

        publicUrl,

        uploadUrl: null as string | null,

        mock: true as const,

        message:

          'MEDIA_BUCKET missing or AWS creds unavailable — use publicUrl manually or paste an image URL',

      };

    }



    const command = new PutObjectCommand({

      Bucket: this.bucket,

      Key: key,

      ContentType: params.contentType,

    });

    const uploadUrl = await getSignedUrl(this.s3, command, { expiresIn: 600 });

    const publicUrl = this.publicUrl(key);



    return {

      key,

      publicUrl,

      uploadUrl,

      mock: false as const,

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


