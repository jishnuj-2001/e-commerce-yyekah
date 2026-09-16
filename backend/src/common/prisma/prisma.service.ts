import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';

function withPoolParams(rawUrl: string, nodeEnv: string): string {
  const url = rawUrl.trim();
  if (!url) return url;
  const isProd = nodeEnv === 'production';
  const sep = url.includes('?') ? '&' : '?';
  const parts: string[] = [];
  if (!url.includes('connection_limit=')) {
    parts.push(isProd ? 'connection_limit=10' : 'connection_limit=5');
  }
  if (!url.includes('pool_timeout=')) {
    parts.push('pool_timeout=20');
  }
  if (!isProd && url.includes('-pooler.') && !url.includes('pgbouncer=')) {
    parts.push('pgbouncer=true');
  }
  return parts.length ? `${url}${sep}${parts.join('&')}` : url;
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService) {
    const raw = config.get<string>('DATABASE_URL') ?? '';
    const nodeEnv = config.get<string>('NODE_ENV') ?? 'development';
    const url = withPoolParams(raw, nodeEnv);
    super(
      raw && url !== raw
        ? { datasources: { db: { url } } }
        : undefined,
    );
  }

  async onModuleInit() {
    const maxAttempts = 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await this.$connect();
        return;
      } catch (err) {
        const msg = String(err);
        if (attempt === maxAttempts) {
          this.logger.warn(
            `Database unavailable after ${maxAttempts} attempts — wake Neon / check DATABASE_URL. ${msg}`,
          );
          return;
        }
        this.logger.warn(
          `Database connect attempt ${attempt}/${maxAttempts} failed — retrying…`,
        );
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
