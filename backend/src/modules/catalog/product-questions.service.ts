import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Prisma,
  ProductQuestionStatus,
  ProductStatus,
  StaffRole,
  SupportTicketCategory,
  SupportTicketStatus,
  SupportTicketType,
  TicketMessageAuthor,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthUser } from '../../common/auth/current-user.decorator';
import { AlertsService } from '../alerts/alerts.service';
import { NotificationsService } from '../notifications/notifications.service';
import { normalizeCustomerImageAttachments } from '../../common/http/allowed-media-url';

export type QuestionAttachment = {
  name: string;
  contentType: string;
  dataUrl?: string;
  url?: string;
};

const MAX_OPEN_PER_USER = 3;
const MAX_SUBMITS_PER_HOUR_PER_PRODUCT = 5;
const MAX_PUBLIC_PAGE_SIZE = 50;
const MAX_ADMIN_PAGE_SIZE = 50;
const MAX_MINE_PAGE_SIZE = 30;
const MAX_ATTACHMENT_DATA_URL = 400_000;

@Injectable()
export class ProductQuestionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly alerts: AlertsService,
    private readonly config: ConfigService,
  ) {}

  private publicDisplayName(
    displayName: string | null | undefined,
    email?: string | null,
  ) {
    const n = displayName?.trim();
    if (!n) return 'Customer';
    if (n.includes('@')) return 'Customer';
    const local = email?.split('@')[0]?.trim().toLowerCase();
    if (local && n.toLowerCase() === local) return 'Customer';
    return n.split(/\s+/)[0];
  }

  private storefrontOrigin() {
    const explicit = (this.config.get<string>('STOREFRONT_PUBLIC_URL') || '').trim();
    if (explicit) return explicit.replace(/\/$/, '');
    const cors = (this.config.get<string>('CORS_ORIGINS') || '')
      .split(',')
      .map((s) => s.trim())
      .find((s) => s.startsWith('http'));
    return (cors || 'http://localhost:3000').replace(/\/$/, '');
  }

  private productQuestionsUrl(productId: string, slug?: string | null) {
    const id = slug?.trim() || productId;
    return `${this.storefrontOrigin()}/product/${encodeURIComponent(id)}`;
  }

  private mapPublicAnswer(
    answer: {
      body: string;
      attachmentsJson: Prisma.JsonValue | null;
      createdAt: Date;
    } | null,
  ) {
    if (!answer) return null;
    return {
      body: answer.body,
      attachments: (answer.attachmentsJson as QuestionAttachment[] | null) ?? null,
      createdAt: answer.createdAt.toISOString(),
    };
  }

  private normalizeCustomerAttachments(raw?: QuestionAttachment[]) {
    return normalizeCustomerImageAttachments(raw, this.config);
  }

  private normalizeStaffAttachments(raw?: QuestionAttachment[]) {
    return (raw ?? []).slice(0, 3).map((a) => ({
      name: (a.name || 'photo').slice(0, 120),
      contentType: (a.contentType || 'image/jpeg').slice(0, 80),
      dataUrl: (a.dataUrl || a.url || '').slice(0, MAX_ATTACHMENT_DATA_URL),
    }));
  }

  private async resolveProductId(idOrSlug: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        status: ProductStatus.PUBLISHED,
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      select: { id: true },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product.id;
  }

  /** Storefront: published answers for everyone; asker also sees their own OPEN / REJECTED. */
  async listPublic(
    idOrSlug: string,
    params?: { page?: number; pageSize?: number; viewerUserId?: string | null },
  ) {
    const productId = await this.resolveProductId(idOrSlug);
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(
      MAX_PUBLIC_PAGE_SIZE,
      Math.max(1, params?.pageSize ?? 20),
    );
    const viewerUserId = params?.viewerUserId?.trim() || null;
    const where: Prisma.ProductQuestionWhereInput = {
      productId,
      OR: [
        { status: ProductQuestionStatus.ANSWERED },
        ...(viewerUserId
          ? [
              {
                userId: viewerUserId,
                status: {
                  in: [
                    ProductQuestionStatus.OPEN,
                    ProductQuestionStatus.REJECTED,
                  ],
                },
              },
            ]
          : []),
      ],
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.productQuestion.count({ where }),
      this.prisma.productQuestion.findMany({
        where,
        include: { answer: true },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      productId,
      items: rows.map((q) => ({
        id: q.id,
        displayName: this.publicDisplayName(q.displayName, q.email),
        body: q.body,
        status: q.status,
        mine: Boolean(viewerUserId && q.userId === viewerUserId),
        attachments:
          (q.attachmentsJson as QuestionAttachment[] | null) ?? null,
        createdAt: q.createdAt.toISOString(),
        answer: this.mapPublicAnswer(q.answer),
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async listMine(
    userId: string,
    params?: { page?: number; pageSize?: number; productId?: string },
  ) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(
      MAX_MINE_PAGE_SIZE,
      Math.max(1, params?.pageSize ?? 20),
    );
    const productId = params?.productId?.trim() || undefined;
    const where: Prisma.ProductQuestionWhereInput = {
      userId,
      ...(productId ? { productId } : {}),
      status: {
        in: [
          ProductQuestionStatus.OPEN,
          ProductQuestionStatus.ANSWERED,
          ProductQuestionStatus.REJECTED,
        ],
      },
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.productQuestion.count({ where }),
      this.prisma.productQuestion.findMany({
        where,
        include: {
          answer: true,
          product: { select: { id: true, name: true, slug: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      items: rows.map((q) => ({
        id: q.id,
        productId: q.productId,
        product: q.product,
        displayName: this.publicDisplayName(q.displayName, q.email),
        body: q.body,
        status: q.status,
        createdAt: q.createdAt.toISOString(),
        href: this.productQuestionsUrl(q.product.id, q.product.slug),
        answer: this.mapPublicAnswer(q.answer),
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async createFromCustomer(
    userId: string,
    productId: string,
    input: { body: string; attachments?: QuestionAttachment[] },
  ) {
    const body = input.body?.trim();
    if (!body || body.length < 5) {
      throw new BadRequestException('Question must be at least 5 characters');
    }
    if (body.length > 2000) {
      throw new BadRequestException('Question is too long');
    }

    const product = await this.prisma.product.findFirst({
      where: { id: productId, status: ProductStatus.PUBLISHED },
      select: { id: true, name: true, slug: true },
    });
    if (!product) throw new NotFoundException('Product not found');

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('Account not found');
    if (!user.email?.trim() || !user.emailVerifiedAt) {
      throw new BadRequestException(
        'Verify your email before asking a product question',
      );
    }
    const profileName = user.name?.trim();
    if (!profileName) {
      throw new BadRequestException(
        'Add a display name on your profile before asking a product question',
      );
    }

    const openCount = await this.prisma.productQuestion.count({
      where: { userId, status: ProductQuestionStatus.OPEN },
    });
    if (openCount >= MAX_OPEN_PER_USER) {
      throw new BadRequestException(
        `You already have ${MAX_OPEN_PER_USER} open questions — wait for a reply before asking another`,
      );
    }

    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentOnProduct = await this.prisma.productQuestion.count({
      where: {
        userId,
        productId: product.id,
        createdAt: { gte: hourAgo },
      },
    });
    if (recentOnProduct >= MAX_SUBMITS_PER_HOUR_PER_PRODUCT) {
      throw new BadRequestException(
        'Too many questions on this piece — try again in an hour',
      );
    }

    const displayName = profileName.split(/\s+/)[0];

    const attachments = this.normalizeCustomerAttachments(input.attachments);

    const row = await this.prisma.productQuestion.create({
      data: {
        productId: product.id,
        userId,
        email: user.email.trim().toLowerCase(),
        displayName,
        body,
        status: ProductQuestionStatus.OPEN,
        attachmentsJson: attachments.length ? attachments : undefined,
      },
      include: { answer: true },
    });

    void this.alerts
      .emit({
        type: 'product_question.opened',
        severity: 'info',
        title: `New product question · ${product.name}`,
        href: `/experience/product-questions?view=open`,
        payload: { questionId: row.id, productId: product.id },
      })
      .catch(() => {});

    return {
      id: row.id,
      displayName: this.publicDisplayName(row.displayName, row.email),
      body: row.body,
      status: row.status,
      mine: true,
      attachments:
        (row.attachmentsJson as QuestionAttachment[] | null) ?? null,
      createdAt: row.createdAt.toISOString(),
      answer: null,
    };
  }

  async listAdmin(params?: {
    status?: ProductQuestionStatus;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(
      MAX_ADMIN_PAGE_SIZE,
      Math.max(1, params?.pageSize ?? 30),
    );
    const where: Prisma.ProductQuestionWhereInput = {};
    if (params?.status) where.status = params.status;

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.productQuestion.count({ where }),
      this.prisma.productQuestion.findMany({
        where,
        include: {
          answer: true,
          product: { select: { id: true, name: true, slug: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const userIds = [
      ...new Set(
        rows.map((r) => r.userId).filter((id): id is string => Boolean(id)),
      ),
    ];
    const orderRows = userIds.length
      ? await this.prisma.order.findMany({
          where: { userId: { in: userIds } },
          orderBy: { createdAt: 'desc' },
          select: {
            userId: true,
            orderNumber: true,
            status: true,
            createdAt: true,
            totalPaise: true,
          },
        })
      : [];
    const ordersByUser = new Map<
      string,
      {
        orderNumber: string;
        status: string;
        createdAt: string;
        totalPaise: number;
      }[]
    >();
    for (const o of orderRows) {
      if (!o.userId) continue;
      const list = ordersByUser.get(o.userId) ?? [];
      if (list.length >= 12) continue;
      list.push({
        orderNumber: o.orderNumber,
        status: o.status,
        createdAt: o.createdAt.toISOString(),
        totalPaise: o.totalPaise,
      });
      ordersByUser.set(o.userId, list);
    }

    return {
      items: rows.map((q) => ({
        ...this.mapAdminRow(q),
        customerOrders: q.userId ? (ordersByUser.get(q.userId) ?? []) : [],
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async answer(
    questionId: string,
    input: {
      body: string;
      attachments?: QuestionAttachment[];
      staffUserId?: string | null;
    },
  ) {
    const body = input.body?.trim();
    if (!body) throw new BadRequestException('Answer body is required');

    const q = await this.prisma.productQuestion.findUnique({
      where: { id: questionId },
      include: { answer: true, product: { select: { id: true, name: true, slug: true } } },
    });
    if (!q) throw new NotFoundException('Question not found');
    if (q.status === ProductQuestionStatus.REJECTED) {
      throw new BadRequestException('Cannot answer a rejected question');
    }

    const attachments = this.normalizeStaffAttachments(input.attachments);
    const edited = Boolean(q.answer);

    if (q.answer) {
      await this.prisma.productQuestionAnswer.update({
        where: { id: q.answer.id },
        data: {
          body,
          attachmentsJson: attachments.length ? attachments : undefined,
          staffUserId: input.staffUserId ?? q.answer.staffUserId,
        },
      });
    } else {
      await this.prisma.productQuestionAnswer.create({
        data: {
          questionId: q.id,
          body,
          attachmentsJson: attachments.length ? attachments : undefined,
          staffUserId: input.staffUserId ?? undefined,
        },
      });
    }

    await this.prisma.productQuestion.update({
      where: { id: q.id },
      data: { status: ProductQuestionStatus.ANSWERED },
    });

    const href = this.productQuestionsUrl(q.product.id, q.product.slug);
    void this.notifications
      .sendProductQuestionAnswered({
        to: q.email,
        userId: q.userId,
        productName: q.product.name,
        questionBody: q.body,
        answerBody: body,
        href,
        edited,
      })
      .catch(() => {});

    return this.getAdminOne(questionId);
  }

  async reject(questionId: string, opts?: { skipNotify?: boolean }) {
    const q = await this.prisma.productQuestion.findUnique({
      where: { id: questionId },
      include: { product: { select: { id: true, name: true, slug: true } } },
    });
    if (!q) throw new NotFoundException('Question not found');
    await this.prisma.productQuestion.update({
      where: { id: questionId },
      data: { status: ProductQuestionStatus.REJECTED },
    });
    if (!opts?.skipNotify) {
      void this.notifications
        .sendProductQuestionRejected({
          to: q.email,
          userId: q.userId,
          productName: q.product.name,
          questionBody: q.body,
        })
        .catch(() => {});
    }
    return this.getAdminOne(questionId);
  }

  async convertToSupport(questionId: string, orderNumber: string) {
    const number = orderNumber?.trim();
    if (!number) throw new BadRequestException('Pick an order');

    const q = await this.prisma.productQuestion.findUnique({
      where: { id: questionId },
      include: { product: { select: { id: true, name: true, slug: true } } },
    });
    if (!q) throw new NotFoundException('Question not found');
    if (!q.userId) {
      throw new BadRequestException(
        'This question has no account attached — open Support from the order instead',
      );
    }

    const order = await this.prisma.order.findFirst({
      where: {
        orderNumber: number,
        userId: q.userId,
      },
      select: { id: true, orderNumber: true, userId: true },
    });
    if (!order) {
      throw new BadRequestException(
        'That order does not belong to this customer',
      );
    }

    const tail = order.orderNumber.replace(/\W/g, '').slice(-4).toUpperCase();
    const ticketNumber = `YK-${tail}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
    const message = `Moved from product Q&A on ${q.product.name}:\n\n${q.body}`;

    const ticket = await this.prisma.$transaction(async (tx) => {
      const created = await tx.supportTicket.create({
        data: {
          ticketNumber,
          userId: q.userId!,
          orderId: order.id,
          type: SupportTicketType.SUPPORT,
          category: SupportTicketCategory.OTHER,
          message,
          status: SupportTicketStatus.OPEN,
        },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: created.id,
          authorKind: TicketMessageAuthor.SYSTEM,
          body: `Converted from product question ${q.id}.`,
        },
      });
      await tx.supportTicketMessage.create({
        data: {
          ticketId: created.id,
          authorKind: TicketMessageAuthor.CUSTOMER,
          authorUserId: q.userId,
          body: q.body,
        },
      });
      await tx.productQuestion.update({
        where: { id: q.id },
        data: { status: ProductQuestionStatus.REJECTED },
      });
      return created;
    });

    void this.alerts
      .emit({
        type: 'support.opened',
        severity: 'info',
        title: `Q&A converted to ticket · ${ticket.ticketNumber}`,
        href: `/experience/support?ticket=${ticket.id}`,
        payload: { ticketId: ticket.id, questionId: q.id },
      })
      .catch(() => {});

    void this.notifications
      .sendSupportStatus({
        to: q.email,
        ticketNumber: ticket.ticketNumber,
        orderNumber: order.orderNumber,
        event: 'SUPPORT_TICKET_OPENED',
        subject: `We opened a private ticket · ${ticket.ticketNumber}`,
        summary:
          'Your product question looked like an order issue, so we moved it to a private support ticket. Continue in Account → Tickets.',
      })
      .catch(() => {});

    return {
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      question: await this.getAdminOne(questionId),
    };
  }

  private mapAdminRow(q: {
    id: string;
    productId: string;
    product: { id: string; name: string; slug: string };
    email: string;
    displayName: string | null;
    body: string;
    status: ProductQuestionStatus;
    attachmentsJson: Prisma.JsonValue | null;
    createdAt: Date;
    updatedAt: Date;
    userId: string | null;
    answer: {
      id: string;
      body: string;
      attachmentsJson: Prisma.JsonValue | null;
      staffUserId: string | null;
      createdAt: Date;
    } | null;
  }) {
    return {
      id: q.id,
      productId: q.productId,
      product: q.product,
      userId: q.userId,
      email: q.email,
      displayName: q.displayName,
      body: q.body,
      status: q.status,
      attachments: (q.attachmentsJson as QuestionAttachment[] | null) ?? null,
      createdAt: q.createdAt.toISOString(),
      updatedAt: q.updatedAt.toISOString(),
      storefrontHref: this.productQuestionsUrl(q.product.id, q.product.slug),
      answer: q.answer
        ? {
            id: q.answer.id,
            body: q.answer.body,
            attachments:
              (q.answer.attachmentsJson as QuestionAttachment[] | null) ?? null,
            staffUserId: q.answer.staffUserId,
            createdAt: q.answer.createdAt.toISOString(),
          }
        : null,
    };
  }

  private async getAdminOne(id: string) {
    const q = await this.prisma.productQuestion.findUnique({
      where: { id },
      include: {
        answer: true,
        product: { select: { id: true, name: true, slug: true } },
      },
    });
    if (!q) throw new NotFoundException('Question not found');
    const customerOrders = q.userId
      ? await this.prisma.order.findMany({
          where: { userId: q.userId },
          orderBy: { createdAt: 'desc' },
          take: 12,
          select: {
            orderNumber: true,
            status: true,
            createdAt: true,
            totalPaise: true,
          },
        })
      : [];
    return {
      ...this.mapAdminRow(q),
      customerOrders: customerOrders.map((o) => ({
        orderNumber: o.orderNumber,
        status: o.status,
        createdAt: o.createdAt.toISOString(),
        totalPaise: o.totalPaise,
      })),
    };
  }

  async resolveStaffUser(auth: AuthUser) {
    if (auth.email) {
      const byEmail = await this.prisma.user.findFirst({
        where: { email: { equals: auth.email, mode: 'insensitive' } },
      });
      if (byEmail) {
        if (
          byEmail.role === StaffRole.CUSTOMER &&
          auth.role !== StaffRole.CUSTOMER
        ) {
          return this.prisma.user.update({
            where: { id: byEmail.id },
            data: { role: auth.role, cognitoSub: auth.sub },
          });
        }
        return byEmail;
      }
    }
    const bySub = await this.prisma.user.findUnique({
      where: { cognitoSub: auth.sub },
    });
    if (bySub) return bySub;
    return this.prisma.user.create({
      data: {
        cognitoSub: auth.sub,
        email: auth.email ?? `${auth.sub}@staff.local`,
        name: auth.email?.split('@')[0] ?? 'Staff',
        role: auth.role,
      },
    });
  }
}
