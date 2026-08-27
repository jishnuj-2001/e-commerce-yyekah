import { Injectable } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params?: {
    q?: string;
    page?: number;
    pageSize?: number;
    sort?: 'recent' | 'spent' | 'orders';
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 20));
    const q = params?.q;
    const where: Prisma.OrderWhereInput = q?.trim()
      ? {
          OR: [
            { email: { contains: q.trim(), mode: 'insensitive' } },
            { phone: { contains: q.trim() } },
            { shippingName: { contains: q.trim(), mode: 'insensitive' } },
          ],
        }
      : {};

    const orders = await this.prisma.order.findMany({
      where,
      select: {
        email: true,
        phone: true,
        shippingName: true,
        shippingCity: true,
        totalPaise: true,
        status: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });

    const map = new Map<
      string,
      {
        email: string;
        name: string | null;
        phone: string | null;
        city: string | null;
        orders: number;
        spentPaise: number;
        lastOrderAt: string;
      }
    >();

    for (const o of orders) {
      const key = o.email.toLowerCase();
      const unpaid: OrderStatus[] = [
        OrderStatus.CANCELLED,
        OrderStatus.FAILED_PAYMENT,
        OrderStatus.PENDING_PAYMENT,
      ];
      const paid = !unpaid.includes(o.status);
      const cur = map.get(key);
      if (!cur) {
        map.set(key, {
          email: o.email,
          name: o.shippingName,
          phone: o.phone,
          city: o.shippingCity,
          orders: 1,
          spentPaise: paid ? o.totalPaise : 0,
          lastOrderAt: o.createdAt.toISOString(),
        });
      } else {
        cur.orders += 1;
        if (paid) cur.spentPaise += o.totalPaise;
        if (!cur.name && o.shippingName) cur.name = o.shippingName;
        if (!cur.phone && o.phone) cur.phone = o.phone;
      }
    }

    let items = [...map.values()];
    if (params?.sort === 'spent') {
      items.sort((a, b) => b.spentPaise - a.spentPaise);
    } else if (params?.sort === 'orders') {
      items.sort((a, b) => b.orders - a.orders);
    } else {
      items.sort(
        (a, b) => +new Date(b.lastOrderAt) - +new Date(a.lastOrderAt),
      );
    }

    const total = items.length;
    const start = (page - 1) * pageSize;
    return {
      items: items.slice(start, start + pageSize),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async get(email: string) {
    const normalized = email.trim().toLowerCase();
    const orders = await this.prisma.order.findMany({
      where: { email: { equals: normalized, mode: 'insensitive' } },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });
    const notes = await this.prisma.customerNote.findMany({
      where: { email: normalized },
      orderBy: { createdAt: 'desc' },
    });

    const userIds = [
      ...new Set(
        orders.map((o) => o.userId).filter((id): id is string => Boolean(id)),
      ),
    ];
    const users = await this.prisma.user.findMany({
      where: {
        OR: [
          {
            email: { equals: normalized, mode: 'insensitive' },
            emailVerifiedAt: { not: null },
          },
          ...(userIds.length ? [{ id: { in: userIds } }] : []),
        ],
      },
      select: {
        name: true,
        email: true,
        phone: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        announceEmailOptIn: true,
      },
    });

    let verifiedEmail: string | null = null;
    let verifiedPhone: string | null = null;
    let profileName: string | null = null;
    let announceEmailOptIn: boolean | null = null;

    for (const u of users) {
      if (!profileName && u.name) profileName = u.name;
      if (u.emailVerifiedAt && u.email?.includes('@')) {
        verifiedEmail = u.email;
        announceEmailOptIn = u.announceEmailOptIn;
      }
      if (u.phoneVerifiedAt && u.phone) {
        verifiedPhone = u.phone;
      }
    }

    const spentPaise = orders.reduce((sum, o) => {
      const unpaid: OrderStatus[] = [
        OrderStatus.CANCELLED,
        OrderStatus.FAILED_PAYMENT,
        OrderStatus.PENDING_PAYMENT,
      ];
      return unpaid.includes(o.status) ? sum : sum + o.totalPaise;
    }, 0);

    return {
      email: normalized,
      name: profileName || orders[0]?.shippingName || null,
      verifiedEmail,
      verifiedPhone,
      announceEmailOptIn,
      orderCount: orders.length,
      spentPaise,
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        totalPaise: o.totalPaise,
        createdAt: o.createdAt.toISOString(),
      })),
      notes,
    };
  }

  addNote(email: string, note: string, createdBy?: string) {
    return this.prisma.customerNote.create({
      data: {
        email: email.trim().toLowerCase(),
        note,
        createdBy,
      },
    });
  }
}
