import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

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
