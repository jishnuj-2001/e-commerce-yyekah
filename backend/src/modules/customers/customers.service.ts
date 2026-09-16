import { Injectable } from '@nestjs/common';
import { OrderStatus, Prisma, StaffRole } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EmailRateLimitService } from '../notifications/email-rate-limit.service';

type CustomerRow = {
  email: string;
  name: string | null;
  phone: string | null;
  city: string | null;
  orders: number;
  spentPaise: number;
  lastOrderAt: string | null;
  accountCreatedAt: string | null;
  userId: string | null;
  registered: boolean;
  emailVerified: boolean;
  announceEmailOptIn: boolean | null;
  source: 'account' | 'order_only' | 'both';
};

const UNPAID: OrderStatus[] = [
  OrderStatus.CANCELLED,
  OrderStatus.FAILED_PAYMENT,
  OrderStatus.PENDING_PAYMENT,
];

const TEST_EMAIL_SUFFIX = '@yyekah.test';

function isRealEmail(email: string | null | undefined): email is string {
  const e = email?.trim().toLowerCase() ?? '';
  return e.includes('@') && !e.endsWith(TEST_EMAIL_SUFFIX);
}

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailRateLimit: EmailRateLimitService,
  ) {}

  async list(params?: {
    q?: string;
    page?: number;
    pageSize?: number;
    sort?: 'recent' | 'spent' | 'orders';
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 20));
    const q = params?.q?.trim().toLowerCase();

    const userWhere: Prisma.UserWhereInput = {
      role: StaffRole.CUSTOMER,
      email: { not: null },
      NOT: { email: { endsWith: TEST_EMAIL_SUFFIX } },
      AND: [
        ...(q
          ? [
              {
                OR: [
                  { email: { contains: q, mode: 'insensitive' as const } },
                  { phone: { contains: q } },
                  { name: { contains: q, mode: 'insensitive' as const } },
                ],
              },
            ]
          : []),
      ],
    };

    const orderWhere: Prisma.OrderWhereInput = {
      AND: [
        {
          OR: [
            { email: { not: '' } },
            { userId: { not: null } },
          ],
        },
        ...(q
          ? [
              {
                OR: [
                  { email: { contains: q, mode: 'insensitive' as const } },
                  { phone: { contains: q } },
                  {
                    shippingName: {
                      contains: q,
                      mode: 'insensitive' as const,
                    },
                  },
                ],
              },
            ]
          : []),
      ],
    };

    const [users, orders] = await Promise.all([
      this.prisma.user.findMany({
        where: userWhere,
        select: {
          id: true,
          email: true,
          name: true,
          phone: true,
          emailVerifiedAt: true,
          announceEmailOptIn: true,
          createdAt: true,
        },
        take: 5000,
      }),
      this.prisma.order.findMany({
        where: orderWhere,
        select: {
          email: true,
          phone: true,
          userId: true,
          shippingName: true,
          shippingCity: true,
          totalPaise: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 5000,
      }),
    ]);

    const map = new Map<string, CustomerRow>();
    const userIdToKey = new Map<string, string>();

    for (const u of users) {
      if (!isRealEmail(u.email)) continue;
      const key = u.email.trim().toLowerCase();
      userIdToKey.set(u.id, key);
      map.set(key, {
        email: u.email.trim(),
        name: u.name,
        phone: u.phone,
        city: null,
        orders: 0,
        spentPaise: 0,
        lastOrderAt: null,
        accountCreatedAt: u.createdAt.toISOString(),
        userId: u.id,
        registered: Boolean(u.emailVerifiedAt),
        emailVerified: Boolean(u.emailVerifiedAt),
        announceEmailOptIn: u.announceEmailOptIn,
        source: 'account',
      });
    }

    for (const o of orders) {
      const emailKey = o.email?.trim().toLowerCase();
      if (emailKey?.endsWith(TEST_EMAIL_SUFFIX)) continue;

      const key =
        (o.userId && userIdToKey.get(o.userId)) ||
        (emailKey && emailKey.includes('@') ? emailKey : null);
      if (!key) continue;

      const paid = !UNPAID.includes(o.status);
      const cur = map.get(key);
      if (!cur) {
        if (!emailKey || !emailKey.includes('@')) continue;
        map.set(key, {
          email: o.email.trim(),
          name: o.shippingName,
          phone: o.phone,
          city: o.shippingCity,
          orders: 1,
          spentPaise: paid ? o.totalPaise : 0,
          lastOrderAt: o.createdAt.toISOString(),
          accountCreatedAt: null,
          userId: o.userId,
          registered: false,
          emailVerified: false,
          announceEmailOptIn: null,
          source: 'order_only',
        });
      } else {
        cur.orders += 1;
        if (paid) cur.spentPaise += o.totalPaise;
        if (!cur.name && o.shippingName) cur.name = o.shippingName;
        if (!cur.phone && o.phone) cur.phone = o.phone;
        if (!cur.city && o.shippingCity) cur.city = o.shippingCity;
        const orderAt = o.createdAt.toISOString();
        if (!cur.lastOrderAt || orderAt > cur.lastOrderAt) {
          cur.lastOrderAt = orderAt;
        }
        if (cur.userId) {
          cur.source = 'both';
        } else if (o.userId) {
          cur.userId = o.userId;
          cur.source = 'both';
        }
      }
    }

    let items = [...map.values()];
    if (params?.sort === 'spent') {
      items.sort((a, b) => b.spentPaise - a.spentPaise);
    } else if (params?.sort === 'orders') {
      items.sort((a, b) => b.orders - a.orders);
    } else {
      items.sort((a, b) => {
        const ta = Math.max(
          a.lastOrderAt ? +new Date(a.lastOrderAt) : 0,
          a.accountCreatedAt ? +new Date(a.accountCreatedAt) : 0,
        );
        const tb = Math.max(
          b.lastOrderAt ? +new Date(b.lastOrderAt) : 0,
          b.accountCreatedAt ? +new Date(b.accountCreatedAt) : 0,
        );
        return tb - ta;
      });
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

  async get(identifier: string) {
    const normalized = identifier.trim().toLowerCase();
    const phoneDigits = normalized.replace(/\D/g, '');
    const isEmail = normalized.includes('@');

    const orderWhere: Prisma.OrderWhereInput = isEmail
      ? { email: { equals: normalized, mode: 'insensitive' } }
      : phoneDigits
        ? {
            OR: [
              { phone: { contains: phoneDigits } },
              { email: { equals: normalized, mode: 'insensitive' } },
            ],
          }
        : { email: { equals: normalized, mode: 'insensitive' } };

    const orders = await this.prisma.order.findMany({
      where: orderWhere,
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });
    const noteEmail = isEmail
      ? normalized
      : orders[0]?.email?.trim().toLowerCase() || normalized;
    const notes = await this.prisma.customerNote.findMany({
      where: { email: noteEmail },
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
          ...(phoneDigits
            ? [{ phone: { contains: phoneDigits }, role: StaffRole.CUSTOMER }]
            : []),
          ...(userIds.length ? [{ id: { in: userIds } }] : []),
        ],
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        emailVerifiedAt: true,
        announceEmailOptIn: true,
      },
    });

    let verifiedEmail: string | null = null;
    let profilePhone: string | null = null;
    let profileName: string | null = null;
    let announceEmailOptIn: boolean | null = null;
    let userId: string | null = null;

    for (const u of users) {
      if (!userId) userId = u.id;
      if (!profileName && u.name) profileName = u.name;
      if (!profilePhone && u.phone) profilePhone = u.phone;
      if (u.emailVerifiedAt && u.email?.includes('@')) {
        verifiedEmail = u.email;
        announceEmailOptIn = u.announceEmailOptIn;
      }
    }

    const addressUserIds = [
      ...new Set(
        [...userIds, ...(userId ? [userId] : [])].filter(Boolean),
      ),
    ];
    const addresses = addressUserIds.length
      ? await this.prisma.address.findMany({
          where: { userId: { in: addressUserIds } },
          orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
        })
      : [];

    const spentPaise = orders.reduce((sum, o) => {
      return UNPAID.includes(o.status) ? sum : sum + o.totalPaise;
    }, 0);

    const quotaEmail = (verifiedEmail || (isEmail ? normalized : '')).trim().toLowerCase();
    const otpQuota = quotaEmail.includes('@')
      ? await this.emailRateLimit.getOtpQuota(quotaEmail)
      : null;

    return {
      email: verifiedEmail || orders[0]?.email || (isEmail ? normalized : ''),
      name: profileName || orders[0]?.shippingName || null,
      verifiedEmail,
      phone: profilePhone,
      announceEmailOptIn,
      userId,
      registered: Boolean(userId && verifiedEmail),
      orderCount: orders.length,
      spentPaise,
      otpQuota,
      addresses: addresses.map((a) => ({
        id: a.id,
        fullName: a.fullName,
        phone: a.phone,
        line1: a.addressLine1,
        line2: a.addressLine2,
        city: a.city,
        state: a.state,
        pincode: a.pincode,
        countryCode: a.countryCode,
        type: a.type,
        isDefault: a.isDefault,
      })),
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

  resetOtp(email: string) {
    return this.emailRateLimit.softResetOtp(email.trim().toLowerCase());
  }
}
