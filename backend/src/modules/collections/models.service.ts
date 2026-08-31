import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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

  async create(data: {
    name: string;
    imageUrl?: string | null;
    description?: string | null;
    badgeLabel?: string | null;
    presentation?: string | null;
    heightCm?: number | null;
    profileJson?: unknown;
  }) {
    const name = data.name?.trim();
    if (!name) throw new BadRequestException('Name required');
    return this.prisma.modelProfile.create({
      data: {
        name,
        imageUrl: data.imageUrl || null,
        description: data.description?.trim() || null,
        badgeLabel: data.badgeLabel?.trim() || null,
        presentation: data.presentation?.trim() || null,
        heightCm:
          typeof data.heightCm === 'number' && Number.isFinite(data.heightCm)
            ? Math.round(data.heightCm)
            : null,
        profileJson: (data.profileJson ?? null) as never,
      },
    });
  }

  async update(
    id: string,
    data: {
      name?: string;
      imageUrl?: string | null;
      description?: string | null;
      badgeLabel?: string | null;
      presentation?: string | null;
      heightCm?: number | null;
      profileJson?: unknown;
    },
  ) {
    await this.require(id);
    return this.prisma.modelProfile.update({
      where: { id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.imageUrl !== undefined
          ? { imageUrl: data.imageUrl || null }
          : {}),
        ...(data.description !== undefined
          ? { description: data.description?.trim() || null }
          : {}),
        ...(data.badgeLabel !== undefined
          ? { badgeLabel: data.badgeLabel?.trim() || null }
          : {}),
        ...(data.presentation !== undefined
          ? { presentation: data.presentation?.trim() || null }
          : {}),
        ...(data.heightCm !== undefined
          ? {
              heightCm:
                data.heightCm == null
                  ? null
                  : Math.round(Number(data.heightCm)),
            }
          : {}),
        ...(data.profileJson !== undefined
          ? { profileJson: data.profileJson as never }
          : {}),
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
    const slug =
      data.slug?.trim() ||
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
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
    return this.prisma.badgeDef.update({
      where: { id },
      data: {
        ...(data.label !== undefined ? { label: data.label.trim() } : {}),
        ...(data.slug !== undefined ? { slug: data.slug.trim() } : {}),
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
    });
    if (!product) throw new NotFoundException('Product not found');
    return this.prisma.productInterest.create({
      data: {
        email,
        productId: input.productId,
        userId: input.userId || null,
        variantId: input.variantId || null,
        size: input.size || null,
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
}
