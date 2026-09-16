import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  categoryForAlertType,
  isOpsAlertCategory,
  OPS_ALERT_CATEGORY_PREFIXES,
  type OpsAlertCategory,
} from './ops-alert-catalog';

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

  async listPage(params?: {
    unreadOnly?: boolean;
    take?: number;
    cursor?: string;
    category?: string;
  }) {
    const take = Math.min(50, Math.max(1, params?.take ?? 30));
    const category = params?.category
      ? isOpsAlertCategory(params.category)
        ? params.category
        : undefined
      : undefined;
    const decoded = decodeAlertCursor(params?.cursor);
    const where: Prisma.OpsAlertWhereInput = {
      AND: [
        params?.unreadOnly ? { readAt: null } : {},
        categoryWhere(category),
        decoded
          ? {
              OR: [
                { createdAt: { lt: decoded.createdAt } },
                {
                  AND: [
                    { createdAt: decoded.createdAt },
                    { id: { lt: decoded.id } },
                  ],
                },
              ],
            }
          : {},
      ],
    };

    const [rows, unreadCount] = await Promise.all([
      this.prisma.opsAlert.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: take + 1,
      }),
      this.unreadCount(),
    ]);

    const page = rows.slice(0, take);
    const last = page[page.length - 1];
    return {
      items: page.map(toAlertDto),
      unreadCount,
      nextCursor:
        rows.length > take && last
          ? encodeAlertCursor(last.createdAt, last.id)
          : null,
    };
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

function toAlertDto(row: {
  id: string;
  type: string;
  severity: string;
  title: string;
  href: string | null;
  readAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: row.id,
    type: row.type,
    severity: row.severity,
    title: row.title,
    href: row.href,
    readAt: row.readAt,
    createdAt: row.createdAt,
    category: categoryForAlertType(row.type),
  };
}

function categoryWhere(
  category?: OpsAlertCategory,
): Prisma.OpsAlertWhereInput {
  if (!category) return {};
  if (category === 'packing') return { id: '__none__' };
  const prefixes = OPS_ALERT_CATEGORY_PREFIXES[category];
  if (category === 'infra') {
    const others = (
      ['orders', 'inventory', 'support', 'finance'] as const
    ).flatMap((key) => OPS_ALERT_CATEGORY_PREFIXES[key]);
    return {
      NOT: { OR: others.map((p) => ({ type: { startsWith: p } })) },
    };
  }
  return { OR: prefixes.map((p) => ({ type: { startsWith: p } })) };
}

function encodeAlertCursor(createdAt: Date, id: string) {
  return Buffer.from(`${createdAt.toISOString()}|${id}`, 'utf8').toString(
    'base64url',
  );
}

function decodeAlertCursor(
  cursor?: string,
): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const i = raw.lastIndexOf('|');
    if (i < 1) return null;
    const createdAt = new Date(raw.slice(0, i));
    const id = raw.slice(i + 1);
    if (!id || Number.isNaN(createdAt.getTime())) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}
