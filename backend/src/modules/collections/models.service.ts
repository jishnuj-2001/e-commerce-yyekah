import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class ModelsService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.modelProfile.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { products: true } } },
    });
  }

  private normalizeCustomFields(raw: unknown) {
    if (!Array.isArray(raw)) return null;
    const rows = raw
      .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object')
      .map((r) => ({
        key: typeof r.key === 'string' ? r.key.trim() : '',
        value:
          typeof r.value === 'string'
            ? r.value.trim()
            : String(r.value ?? '').trim(),
      }))
      .filter((r) => r.key.length > 0);
    return rows.length ? rows : null;
  }

  private normalizeContactEmail(raw: string | null | undefined) {
    if (raw === undefined) return undefined;
    const v = (raw || '').trim().toLowerCase();
    if (!v) return null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) {
      throw new BadRequestException('Valid contact email required');
    }
    return v;
  }

  private normalizeContactPhone(raw: string | null | undefined) {
    if (raw === undefined) return undefined;
    const v = (raw || '').trim();
    return v || null;
  }

  private normalizeHeightLabel(raw: string | null | undefined) {
    if (raw === undefined) return undefined;
    const v = (raw || '').trim();
    return v || null;
  }

  async create(data: {
    name: string;
    imageUrl?: string | null;
    heightCm?: number | null;
    heightLabel?: string | null;
    customFieldsJson?: unknown;
    contactEmail?: string | null;
    contactPhone?: string | null;
  }) {
    const name = data.name?.trim();
    if (!name) throw new BadRequestException('Name required');
    const customFields = this.normalizeCustomFields(data.customFieldsJson);
    const heightLabel = this.normalizeHeightLabel(data.heightLabel);
    return this.prisma.modelProfile.create({
      data: {
        name,
        imageUrl: data.imageUrl || null,
        heightCm:
          typeof data.heightCm === 'number' && Number.isFinite(data.heightCm)
            ? Math.round(data.heightCm)
            : null,
        heightLabel,
        customFieldsJson: customFields ?? Prisma.DbNull,
        contactEmail: this.normalizeContactEmail(data.contactEmail) ?? null,
        contactPhone: this.normalizeContactPhone(data.contactPhone) ?? null,
        // Clear legacy storefront-facing fields
        description: null,
        badgeLabel: null,
        presentation: null,
        profileJson: Prisma.DbNull,
        useGenericAvatar: false,
      },
    });
  }

  async update(
    id: string,
    data: {
      name?: string;
      imageUrl?: string | null;
      heightCm?: number | null;
      heightLabel?: string | null;
      customFieldsJson?: unknown;
      contactEmail?: string | null;
      contactPhone?: string | null;
    },
  ) {
    await this.require(id);
    const contactEmail = this.normalizeContactEmail(data.contactEmail);
    const contactPhone = this.normalizeContactPhone(data.contactPhone);
    return this.prisma.modelProfile.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.imageUrl !== undefined
          ? { imageUrl: data.imageUrl || null }
          : {}),
        ...(data.heightCm !== undefined
          ? {
              heightCm:
                data.heightCm == null
                  ? null
                  : Math.round(Number(data.heightCm)),
            }
          : {}),
        ...(data.heightLabel !== undefined
          ? { heightLabel: this.normalizeHeightLabel(data.heightLabel) }
          : {}),
        ...(data.customFieldsJson !== undefined
          ? {
              customFieldsJson:
                this.normalizeCustomFields(data.customFieldsJson) ??
                Prisma.DbNull,
            }
          : {}),
        ...(contactEmail !== undefined ? { contactEmail } : {}),
        ...(contactPhone !== undefined ? { contactPhone } : {}),
      },
    });
  }

  async remove(id: string) {
    await this.require(id);
    await this.prisma.modelProfile.delete({ where: { id } });
    return { ok: true };
  }

  private async require(id: string) {
    const row = await this.prisma.modelProfile.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Model not found');
    return row;
  }
}

@Injectable()
export class BadgesService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.badgeDef.findMany({
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
  }

  async create(data: {
    label: string;
    slug?: string;
    iconUrl?: string | null;
    sortOrder?: number;
    active?: boolean;
  }) {
    const label = data.label?.trim();
    if (!label) throw new BadRequestException('Label required');
    const base = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    let slug = base || `craft-${Date.now()}`;
    const clash = await this.prisma.badgeDef.findUnique({ where: { slug } });
    if (clash) slug = `${slug}-${Date.now().toString(36)}`;
    return this.prisma.badgeDef.create({
      data: {
        label,
        slug,
        iconUrl: data.iconUrl || null,
        sortOrder: data.sortOrder ?? 0,
        active: data.active ?? true,
      },
    });
  }

  async update(
    id: string,
    data: {
      label?: string;
      slug?: string;
      iconUrl?: string | null;
      sortOrder?: number;
      active?: boolean;
    },
  ) {
    const existing = await this.prisma.badgeDef.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Badge not found');
    const nextLabel =
      data.label !== undefined ? data.label.trim() : existing.label;
    if (!nextLabel) throw new BadRequestException('Label required');
    let slug = existing.slug;
    if (data.label !== undefined && nextLabel !== existing.label) {
      const base = nextLabel
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      slug = base || existing.slug;
      const clash = await this.prisma.badgeDef.findFirst({
        where: { slug, NOT: { id } },
      });
      if (clash) slug = `${slug}-${Date.now().toString(36)}`;
    }
    return this.prisma.badgeDef.update({
      where: { id },
      data: {
        label: nextLabel,
        slug,
        ...(data.iconUrl !== undefined
          ? { iconUrl: data.iconUrl || null }
          : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
      },
    });
  }

  async remove(id: string) {
    await this.prisma.badgeDef.delete({ where: { id } });
    return { ok: true };
  }

  async ensureDefaults() {
    const defaults = [
      { slug: 'handloom', label: 'Handloom' },
      { slug: 'natural-dye', label: 'Natural dye' },
      { slug: 'hand-embroidery', label: 'Hand embroidery' },
      { slug: 'machine-embroidery', label: 'Machine embroidery' },
      { slug: 'hand-block', label: 'Hand block' },
      { slug: 'khadi', label: 'Khadi' },
    ];
    for (const [i, d] of defaults.entries()) {
      await this.prisma.badgeDef.upsert({
        where: { slug: d.slug },
        create: { ...d, sortOrder: i },
        update: {},
      });
    }
  }
}

@Injectable()
export class InterestService {
  constructor(private readonly prisma: PrismaService) {}

  async createForCustomer(
    userId: string,
    input: {
      productId: string;
      variantId?: string;
      size?: string;
      collectionId?: string;
      note?: string;
    },
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true },
    });
    if (!user?.email?.trim() || !user.emailVerifiedAt) {
      throw new BadRequestException(
        'Sign in and verify your email before showing interest',
      );
    }
    return this.create({
      email: user.email.trim(),
      userId: user.id,
      productId: input.productId,
      variantId: input.variantId,
      size: input.size,
      collectionId: input.collectionId,
      note: input.note,
    });
  }

  async create(input: {
    email: string;
    productId: string;
    userId?: string;
    variantId?: string;
    size?: string;
    collectionId?: string;
    note?: string;
  }) {
    const email = input.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new BadRequestException('Valid email required');
    }
    const product = await this.prisma.product.findUnique({
      where: { id: input.productId },
      include: { variants: true },
    });
    if (!product) throw new NotFoundException('Product not found');

    let variantId = input.variantId || null;
    let size = input.size?.trim() || null;
    let variant = variantId
      ? product.variants.find((v) => v.id === variantId)
      : null;
    if (!variant && size) {
      variant = product.variants.find(
        (v) => v.size.toLowerCase() === size!.toLowerCase(),
      );
      if (variant) variantId = variant.id;
    }
    if (variant && variant.onHand > 0) {
      throw new BadRequestException(
        'Interest is only available for sold-through sizes',
      );
    }
    if (!variant && product.variants.some((v) => v.onHand > 0)) {
      throw new BadRequestException(
        'Select a sold-through size to show interest',
      );
    }
    if (variant) size = variant.size;

    const existing = await this.prisma.productInterest.findFirst({
      where: {
        email,
        productId: input.productId,
        ...(size
          ? { size: { equals: size, mode: 'insensitive' as const } }
          : { size: null }),
        ...(variantId ? { variantId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      return { ...existing, alreadySubmitted: true as const };
    }

    return this.prisma.productInterest.create({
      data: {
        email,
        productId: input.productId,
        userId: input.userId || null,
        variantId,
        size,
        collectionId: input.collectionId || null,
        note: input.note?.trim() || null,
      },
    });
  }

  listDemand() {
    return this.prisma.productInterest.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            images: { orderBy: { sortOrder: 'asc' }, take: 1 },
          },
        },
      },
    });
  }

  async listForCustomer(userId: string, productId?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    if (!user?.email?.trim()) return [];
    const email = user.email.trim().toLowerCase();
    return this.prisma.productInterest.findMany({
      where: {
        OR: [{ userId }, { email }],
        ...(productId ? { productId } : {}),
      },
      select: {
        id: true,
        productId: true,
        size: true,
        variantId: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listDemandSummary(params?: {
    collectionId?: string;
    sort?: 'interest' | 'revenue' | 'recent';
    q?: string;
  }) {
    const where: {
      collectionId?: string;
      product?: { name?: { contains: string; mode: 'insensitive' } };
    } = {};
    if (params?.collectionId) where.collectionId = params.collectionId;
    if (params?.q?.trim()) {
      where.product = {
        name: { contains: params.q.trim(), mode: 'insensitive' },
      };
    }

    const interests = await this.prisma.productInterest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            collection: true,
            pricePaise: true,
            images: { orderBy: { sortOrder: 'asc' }, take: 1 },
            collectionLinks: {
              take: 1,
              include: { collection: { select: { id: true, title: true } } },
            },
            variants: { select: { id: true, sku: true, size: true, onHand: true } },
          },
        },
      },
    });

    type GroupKey = string;
    const groups = new Map<
      GroupKey,
      {
        productId: string;
        variantId: string | null;
        size: string | null;
        sku: string | null;
        interestCount: number;
        uniqueEmails: Set<string>;
        lastInterestAt: Date;
        product: (typeof interests)[0]['product'];
      }
    >();

    for (const row of interests) {
      const key = `${row.productId}:${row.variantId || row.size || 'any'}`;
      const cur = groups.get(key);
      if (!cur) {
        const variant = row.variantId
          ? row.product.variants.find((v) => v.id === row.variantId)
          : row.size
            ? row.product.variants.find((v) => v.size === row.size)
            : null;
        groups.set(key, {
          productId: row.productId,
          variantId: row.variantId,
          size: row.size || variant?.size || null,
          sku: variant?.sku || null,
          interestCount: 1,
          uniqueEmails: new Set([row.email.toLowerCase()]),
          lastInterestAt: row.createdAt,
          product: row.product,
        });
      } else {
        cur.interestCount += 1;
        cur.uniqueEmails.add(row.email.toLowerCase());
        if (row.createdAt > cur.lastInterestAt) cur.lastInterestAt = row.createdAt;
      }
    }

    const productIds = [...new Set([...groups.values()].map((g) => g.productId))];
    const orderItems =
      productIds.length > 0
        ? await this.prisma.orderItem.findMany({
            where: {
              productId: { in: productIds },
              order: {
                status: {
                  notIn: ['CANCELLED', 'FAILED_PAYMENT', 'PENDING_PAYMENT'],
                },
              },
            },
            select: {
              productId: true,
              variantId: true,
              quantity: true,
              unitPaise: true,
              orderId: true,
            },
          })
        : [];

    const statsMap = new Map<
      string,
      { orderIds: Set<string>; units: number; revenue: number }
    >();
    for (const item of orderItems) {
      if (!item.productId) continue;
      const k = `${item.productId}:${item.variantId || 'any'}`;
      const cur = statsMap.get(k) || {
        orderIds: new Set<string>(),
        units: 0,
        revenue: 0,
      };
      cur.orderIds.add(item.orderId);
      cur.units += item.quantity;
      cur.revenue += item.quantity * item.unitPaise;
      statsMap.set(k, cur);
    }

    let items = [...groups.values()].map((g) => {
      const statsKey = `${g.productId}:${g.variantId || 'any'}`;
      const stats = statsMap.get(statsKey) || {
        orderIds: new Set<string>(),
        units: 0,
        revenue: 0,
      };
      const variant = g.variantId
        ? g.product.variants.find((v) => v.id === g.variantId)
        : g.size
          ? g.product.variants.find((v) => v.size === g.size)
          : null;
      const edition = g.product.collectionLinks[0]?.collection;
      return {
        productId: g.productId,
        name: g.product.name,
        slug: g.product.slug,
        heroImage: g.product.images[0]?.url || null,
        collectionId: edition?.id || g.product.collection || null,
        collectionTitle: edition?.title || g.product.collection || null,
        variantId: g.variantId,
        sku: g.sku || variant?.sku || null,
        size: g.size,
        interestCount: g.interestCount,
        uniqueEmails: g.uniqueEmails.size,
        lastInterestAt: g.lastInterestAt.toISOString(),
        ordersCount: stats.orderIds.size,
        unitsSold: stats.units,
        revenuePaise: stats.revenue,
        onHand: variant?.onHand ?? g.product.variants.reduce((s, v) => s + v.onHand, 0),
        status: g.product.status,
      };
    });

    const sort = params?.sort || 'interest';
    if (sort === 'revenue') {
      items.sort((a, b) => b.revenuePaise - a.revenuePaise);
    } else if (sort === 'recent') {
      items.sort(
        (a, b) => +new Date(b.lastInterestAt) - +new Date(a.lastInterestAt),
      );
    } else {
      items.sort((a, b) => b.interestCount - a.interestCount);
    }

    return { items };
  }
}
