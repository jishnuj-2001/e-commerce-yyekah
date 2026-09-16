import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  DEFAULT_INFRA_THRESHOLDS,
  InfraThresholds,
  mergeThresholds,
} from './infra-thresholds';

@Injectable()
export class InfraSettingsService {
  private cache: { at: number; value: InfraThresholds } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async resolved(): Promise<InfraThresholds> {
    if (this.cache && Date.now() - this.cache.at < 15_000) {
      return this.cache.value;
    }
    try {
      const row = await this.prisma.infraSettings.findUnique({
        where: { id: 'default' },
      });
      const value = mergeThresholds(row?.thresholds);
      this.cache = { at: Date.now(), value };
      return value;
    } catch {
      const value = DEFAULT_INFRA_THRESHOLDS;
      this.cache = { at: Date.now(), value };
      return value;
    }
  }

  invalidate() {
    this.cache = null;
  }

  async get(): Promise<InfraThresholds> {
    return this.resolved();
  }

  async update(patch: Partial<InfraThresholds>): Promise<InfraThresholds> {
    const current = await this.resolved();
    const next = mergeThresholds({
      ...current,
      ...patch,
      brevo: { ...current.brevo, ...(patch.brevo ?? {}) },
      neon: { ...current.neon, ...(patch.neon ?? {}) },
      ecs: { ...current.ecs, ...(patch.ecs ?? {}) },
      alb: { ...current.alb, ...(patch.alb ?? {}) },
      cloudfront: { ...current.cloudfront, ...(patch.cloudfront ?? {}) },
    });
    await this.prisma.infraSettings.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        thresholds: next as unknown as Prisma.InputJsonValue,
      },
      update: { thresholds: next as unknown as Prisma.InputJsonValue },
    });
    this.invalidate();
    return next;
  }

  defaults(): InfraThresholds {
    return DEFAULT_INFRA_THRESHOLDS;
  }
}
