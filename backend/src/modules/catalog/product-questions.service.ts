import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  ProductQuestionStatus,
  ProductStatus,
  StaffRole,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { AuthUser } from '../../common/auth/current-user.decorator';

export type QuestionAttachment = {
  name: string;
  contentType: string;
  dataUrl: string;
};

@Injectable()
export class ProductQuestionsService {
  constructor(private readonly prisma: PrismaService) {}

  private publicDisplayName(displayName: string | null | undefined) {
    const n = displayName?.trim();
    return n || 'Customer';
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

  /** Storefront: answered + open questions only — never email/phone. */
  async listPublic(
    idOrSlug: string,
    params?: { page?: number; pageSize?: number },
  ) {
    const productId = await this.resolveProductId(idOrSlug);
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, params?.pageSize ?? 20));
    const where: Prisma.ProductQuestionWhereInput = {
      productId,
      status: { in: [ProductQuestionStatus.OPEN, ProductQuestionStatus.ANSWERED] },
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.productQuestion.count({ where }),
      this.prisma.productQuestion.findMany({
        where,
        include: { answer: true },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      productId,
      items: rows.map((q) => ({
        id: q.id,
        displayName: this.publicDisplayName(q.displayName),
        body: q.body,
        status: q.status,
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
      select: { id: true },
    });
    if (!product) throw new NotFoundException('Product not found');

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new BadRequestException('Account not found');
    if (!user.email?.trim() || !user.emailVerifiedAt) {
      throw new BadRequestException(
        'Verify your email before asking a product question',
      );
    }

    const displayName =
      user.name?.trim()?.split(/\s+/)[0] ||
      user.email.split('@')[0] ||
      null;

    const attachments =
      input.attachments?.slice(0, 3).map((a) => ({
        name: a.name.slice(0, 120),
        contentType: a.contentType.slice(0, 80),
        dataUrl: a.dataUrl.slice(0, 1_800_000),
      })) ?? null;

    const row = await this.prisma.productQuestion.create({
      data: {
        productId: product.id,
        userId,
        email: user.email.trim().toLowerCase(),
        displayName,
        body,
        status: ProductQuestionStatus.OPEN,
        attachmentsJson: attachments ?? undefined,
      },
      include: { answer: true },
    });

    // Public-shaped response (no email)
    return {
      id: row.id,
      displayName: this.publicDisplayName(row.displayName),
      body: row.body,
      status: row.status,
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
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 30));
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

    return {
      items: rows.map((q) => ({
        id: q.id,
        productId: q.productId,
        product: q.product,
        email: q.email,
        displayName: q.displayName,
        body: q.body,
        status: q.status,
        attachments:
          (q.attachmentsJson as QuestionAttachment[] | null) ?? null,
        createdAt: q.createdAt.toISOString(),
        updatedAt: q.updatedAt.toISOString(),
        answer: q.answer
          ? {
              id: q.answer.id,
              body: q.answer.body,
              attachments:
                (q.answer.attachmentsJson as QuestionAttachment[] | null) ??
                null,
              staffUserId: q.answer.staffUserId,
              createdAt: q.answer.createdAt.toISOString(),
            }
          : null,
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
      include: { answer: true },
    });
    if (!q) throw new NotFoundException('Question not found');
    if (q.status === ProductQuestionStatus.REJECTED) {
      throw new BadRequestException('Cannot answer a rejected question');
    }

    const attachments =
      input.attachments?.slice(0, 3).map((a) => ({
        name: a.name.slice(0, 120),
        contentType: a.contentType.slice(0, 80),
        dataUrl: a.dataUrl.slice(0, 1_800_000),
      })) ?? null;

    if (q.answer) {
      await this.prisma.productQuestionAnswer.update({
        where: { id: q.answer.id },
        data: {
          body,
          attachmentsJson: attachments ?? undefined,
          staffUserId: input.staffUserId ?? q.answer.staffUserId,
        },
      });
    } else {
      await this.prisma.productQuestionAnswer.create({
        data: {
          questionId: q.id,
          body,
          attachmentsJson: attachments ?? undefined,
          staffUserId: input.staffUserId ?? undefined,
        },
      });
    }

    await this.prisma.productQuestion.update({
      where: { id: q.id },
      data: { status: ProductQuestionStatus.ANSWERED },
    });

    return this.getAdminOne(questionId);
  }

  async reject(questionId: string) {
    const q = await this.prisma.productQuestion.findUnique({
      where: { id: questionId },
    });
    if (!q) throw new NotFoundException('Question not found');
    await this.prisma.productQuestion.update({
      where: { id: questionId },
      data: { status: ProductQuestionStatus.REJECTED },
    });
    return this.getAdminOne(questionId);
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
    return {
      id: q.id,
      productId: q.productId,
      product: q.product,
      email: q.email,
      displayName: q.displayName,
      body: q.body,
      status: q.status,
      attachments:
        (q.attachmentsJson as QuestionAttachment[] | null) ?? null,
      createdAt: q.createdAt.toISOString(),
      updatedAt: q.updatedAt.toISOString(),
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
