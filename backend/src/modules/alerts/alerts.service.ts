import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

export type OpsAlertInput = {
  type: string;
  severity?: 'info' | 'warning' | 'danger';
  title: string;
  href?: string;
  payload?: Prisma.InputJsonValue;
};

@Injectable()
export class AlertsService {
  constructor(private readonly prisma: PrismaService) {}

  async emit(input: OpsAlertInput) {
    return this.prisma.opsAlert.create({
      data: {
        type: input.type,
        severity: input.severity ?? 'info',
        title: input.title,
        href: input.href ?? null,
        payload: input.payload ?? undefined,
      },
    });
  }

  list(params?: { unreadOnly?: boolean; take?: number }) {
    return this.prisma.opsAlert.findMany({
      where: params?.unreadOnly ? { readAt: null } : undefined,
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, params?.take ?? 40),
    });
  }

  unreadCount() {
    return this.prisma.opsAlert.count({ where: { readAt: null } });
  }

  markRead(id: string) {
    return this.prisma.opsAlert.update({
      where: { id },
      data: { readAt: new Date() },
    });
  }

  markAllRead() {
    return this.prisma.opsAlert.updateMany({
      where: { readAt: null },
      data: { readAt: new Date() },
    });
  }
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(params: {
    actorId?: string | null;
    actorEmail?: string | null;
    action: string;
    entity: string;
    entityId?: string | null;
    meta?: Prisma.InputJsonValue;
  }) {
    return this.prisma.auditEvent.create({
      data: {
        actorId: params.actorId ?? null,
        actorEmail: params.actorEmail ?? null,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId ?? null,
        meta: params.meta ?? undefined,
      },
    });
  }

  list(params?: { take?: number; cursor?: string }) {
    return this.prisma.auditEvent.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(200, params?.take ?? 80),
    });
  }
}
