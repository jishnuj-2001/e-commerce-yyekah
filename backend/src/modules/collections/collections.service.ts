import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CollectionStatus,
  Prisma,
  ProductStatus,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MarketResolutionService } from '../markets/market-resolution.service';

function firstUrl(...values: unknown[]): string {
  for (const value of values) {
    if (Array.isArray(value)) {
      const nested = firstUrl(...value);
      if (nested) return nested;
      continue;
    }
    if (value && typeof value === 'object' && 'imageUrl' in value) {
      const nested = firstUrl((value as { imageUrl?: unknown }).imageUrl);
      if (nested) return nested;
      continue;
    }
    const text = String(value || '').trim();
    if (text) return text;
  }
  return '';
}

/** 4:5 magazine still — Looks, Overview, Frames — not the wide hero. */
function siblingStill(sectionsJson: unknown): string {
  const sections = Array.isArray(sectionsJson) ? sectionsJson : [];
  const pick = (section: Record<string, unknown>) =>
    firstUrl(
      section.galleryUrls,
      section.cards,
      section.imageUrl,
    );
  const preferred = new Set(['stories', 'overview', 'reels', 'lookbook']);
  for (const section of sections) {
    if (!section || typeof section !== 'object') continue;
    const row = section as Record<string, unknown>;
    const type = String(row.type || row.key || '');
    if (!preferred.has(type)) continue;
    const url = pick(row);
    if (url) return url;
  }
  return '';
}

export type CollectionDraftPayload = {
  title?: string;
  subtitle?: string | null;
  periodCode?: string | null;
  navLabel?: string | null;
  coverImageUrl?: string | null;
  heroImageUrl?: string | null;
  mobileHeroImageUrl?: string | null;
  featuredOnHome?: boolean;
  sectionsJson?: Prisma.InputJsonValue;
  lookJson?: Prisma.InputJsonValue;
  productIds?: string[];
  publishAt?: string | null;
  status?: CollectionStatus;
};

@Injectable()
export class CollectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly markets: MarketResolutionService,
  ) {}

  listAdmin() {
    return this.prisma.collection.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: {
        products: {
          orderBy: { sortOrder: 'asc' },
          include: {
            product: {
              select: {
                id: true,
                name: true,
                slug: true,
                status: true,
                pricePaise: true,
                images: { orderBy: { sortOrder: 'asc' }, take: 1 },
              },
            },
          },
        },
      },
    });
  }

  async getAdmin(id: string) {
    const row = await this.prisma.collection.findUnique({
      where: { id },
      include: {
        products: {
          orderBy: { sortOrder: 'asc' },
          include: {
            product: {
              select: {
                id: true,
                name: true,
                slug: true,
                status: true,
                pricePaise: true,
                images: { orderBy: { sortOrder: 'asc' }, take: 1 },
              },
            },
          },
        },
      },
    });
    if (!row) throw new NotFoundException('Collection not found');
    return row;
  }

  async getPreviewPublic(id: string, marketHandle?: string) {
    const row = await this.prisma.collection.findUnique({
      where: { id },
      include: this.publicInclude(),
    });
    if (!row) throw new NotFoundException('Collection not found');
    return this.toPublic(await this.maybePromoteScheduled(row), {
      includeUnpublished: true,
      useDraft: Boolean(row.draftJson),
      marketHandle,
    });
  }

  private normalizePreviewPath(raw?: string | null) {
    if (raw === undefined || raw === null) return null;
    const path = raw
      .trim()
      .toLowerCase()
      .replace(/^\/+|\/+$/g, '')
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (!path) return null;
    if (path === 'collections' || path.startsWith('collections-')) {
      throw new BadRequestException(
        'Preview path cannot collide with the public collections store URL',
      );
    }
    return path;
  }

  private newEditToken() {
    return randomBytes(12).toString('hex');
  }

  async beginEditSession(id: string) {
    await this.getAdmin(id);
    const editToken = this.newEditToken();
    const row = await this.prisma.collection.update({
      where: { id },
      data: { editToken, editTokenAt: new Date() },
    });
    return {
      id: row.id,
      editToken: row.editToken,
      editTokenAt: row.editTokenAt,
      hasPendingDraft: row.draftJson != null,
    };
  }

  async saveDraft(id: string, draft: CollectionDraftPayload) {
    const existing = await this.getAdmin(id);
    const editToken = existing.editToken || this.newEditToken();
    const draftJson: Prisma.InputJsonValue = {
      title: draft.title?.trim() || existing.title,
      subtitle:
        draft.subtitle !== undefined
          ? draft.subtitle?.trim() || null
          : existing.subtitle,
      periodCode:
        draft.periodCode !== undefined
          ? this.normalizePeriodCode(draft.periodCode)
          : existing.periodCode,
      navLabel:
        draft.navLabel !== undefined
          ? draft.navLabel?.trim() || null
          : existing.navLabel,
      coverImageUrl:
        draft.coverImageUrl !== undefined
          ? draft.coverImageUrl || null
          : existing.coverImageUrl,
      heroImageUrl:
        draft.heroImageUrl !== undefined
          ? draft.heroImageUrl || null
          : existing.heroImageUrl,
      mobileHeroImageUrl:
        draft.mobileHeroImageUrl !== undefined
          ? draft.mobileHeroImageUrl || null
          : existing.mobileHeroImageUrl,
      featuredOnHome:
        draft.featuredOnHome !== undefined
          ? Boolean(draft.featuredOnHome)
          : existing.featuredOnHome,
      sectionsJson: draft.sectionsJson ?? existing.sectionsJson ?? [],
      lookJson: draft.lookJson ?? existing.lookJson ?? {},
      productIds: draft.productIds ?? undefined,
      publishAt:
        draft.publishAt !== undefined
          ? draft.publishAt
          : (existing.publishAt?.toISOString() ?? null),
      status: draft.status ?? existing.status,
    };

    if (
      existing.status === CollectionStatus.DRAFT ||
      existing.status === CollectionStatus.ARCHIVED
    ) {
      await this.prisma.collection.update({
        where: { id },
        data: {
          title: String(draftJson.title),
          subtitle: (draftJson.subtitle as string | null) ?? null,
          periodCode: (draftJson.periodCode as string | null) ?? null,
          navLabel: (draftJson.navLabel as string | null) ?? null,
          coverImageUrl: (draftJson.coverImageUrl as string | null) ?? null,
          heroImageUrl: (draftJson.heroImageUrl as string | null) ?? null,
          mobileHeroImageUrl:
            (draftJson.mobileHeroImageUrl as string | null) ?? null,
          featuredOnHome: Boolean(draftJson.featuredOnHome),
          sectionsJson: draftJson.sectionsJson as Prisma.InputJsonValue,
          lookJson: draftJson.lookJson as Prisma.InputJsonValue,
          publishAt: draft.publishAt
            ? new Date(draft.publishAt)
            : draft.publishAt === null
              ? null
              : undefined,
          status:
            draft.status &&
            draft.status !== CollectionStatus.LIVE &&
            draft.status !== CollectionStatus.SCHEDULED
              ? draft.status
              : existing.status,
          draftJson,
          editToken,
          editTokenAt: new Date(),
        },
      });
      if (draft.productIds) {
        await this.setProducts(id, draft.productIds);
      }
      if (
        draft.status === CollectionStatus.LIVE ||
        draft.status === CollectionStatus.SCHEDULED
      ) {
        return this.republish(id, { status: draft.status });
      }
      return this.getAdmin(id);
    }

    await this.prisma.collection.update({
      where: { id },
      data: {
        draftJson,
        editToken,
        editTokenAt: new Date(),
      },
    });
    return this.getAdmin(id);
  }

  async republish(
    id: string,
    opts?: { status?: CollectionStatus; publishAt?: string | null },
  ) {
    const existing = await this.getAdmin(id);
    const draft = (existing.draftJson || null) as CollectionDraftPayload | null;

    const nextStatus =
      opts?.status ||
      draft?.status ||
      (existing.status === CollectionStatus.DRAFT
        ? CollectionStatus.LIVE
        : existing.status);

    const publishAtRaw =
      opts?.publishAt !== undefined
        ? opts.publishAt
        : draft?.publishAt !== undefined
          ? draft.publishAt
          : (existing.publishAt?.toISOString() ?? null);

    const publishAt = publishAtRaw ? new Date(publishAtRaw) : null;
    const resolvedStatus =
      nextStatus === CollectionStatus.ARCHIVED
        ? CollectionStatus.ARCHIVED
        : publishAt && publishAt.getTime() > Date.now()
          ? CollectionStatus.SCHEDULED
          : nextStatus === CollectionStatus.SCHEDULED &&
              (!publishAt || publishAt.getTime() <= Date.now())
            ? CollectionStatus.LIVE
            : nextStatus === CollectionStatus.DRAFT
              ? CollectionStatus.LIVE
              : nextStatus;

    const willFeature =
      draft?.featuredOnHome !== undefined
        ? Boolean(draft.featuredOnHome)
        : existing.featuredOnHome;

    const productIds =
      draft && Array.isArray(draft.productIds)
        ? draft.productIds
        : existing.products.map((p) => p.productId);

    const liveNow = resolvedStatus === CollectionStatus.LIVE;

    await this.prisma.$transaction(async (tx) => {
      await tx.collection.update({
        where: { id },
        data: {
          title: draft?.title?.trim() || existing.title,
          subtitle:
            draft?.subtitle !== undefined
              ? draft.subtitle?.trim() || null
              : existing.subtitle,
          periodCode:
            draft?.periodCode !== undefined
              ? this.normalizePeriodCode(draft.periodCode)
              : existing.periodCode,
          navLabel:
            draft?.navLabel !== undefined
              ? draft.navLabel?.trim() || null
              : existing.navLabel,
          coverImageUrl:
            draft?.coverImageUrl !== undefined
              ? draft.coverImageUrl || null
              : existing.coverImageUrl,
          heroImageUrl:
            draft?.heroImageUrl !== undefined
              ? draft.heroImageUrl || null
              : existing.heroImageUrl,
          mobileHeroImageUrl:
            draft?.mobileHeroImageUrl !== undefined
              ? draft.mobileHeroImageUrl || null
              : existing.mobileHeroImageUrl,
          featuredOnHome: willFeature,
          sectionsJson:
            (draft?.sectionsJson as Prisma.InputJsonValue) ??
            existing.sectionsJson ??
            [],
          lookJson:
            (draft?.lookJson as Prisma.InputJsonValue) ??
            existing.lookJson ??
            {},
          publishAt,
          status: resolvedStatus,
          draftJson: Prisma.DbNull,
          editToken: null,
          editTokenAt: null,
        },
      });

      if (draft && Array.isArray(draft.productIds)) {
        await this.setProducts(id, draft.productIds, tx);
      }

      if (liveNow && willFeature) {
        await this.claimHomeFeature(id, tx);
      }

      if (
        resolvedStatus === CollectionStatus.LIVE ||
        resolvedStatus === CollectionStatus.SCHEDULED
      ) {
        await this.publishCollectionProducts(id, productIds, tx);
      }
    });

    return this.getAdmin(id);
  }

  async clearEditSession(id: string) {
    await this.getAdmin(id);
    await this.prisma.collection.update({
      where: { id },
      data: {
        editToken: null,
        editTokenAt: null,
        draftJson: Prisma.DbNull,
      },
    });
    return this.getAdmin(id);
  }

  /**
   * Publish all linked DRAFT products when collection goes LIVE/SCHEDULED.
   * Already PUBLISHED left alone; ARCHIVED skipped (never un-archived).
   */
  private async publishCollectionProducts(
    collectionId: string,
    extraIds?: string[],
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    const linked = await client.collectionProduct.findMany({
      where: { collectionId },
      select: { productId: true },
    });
    const ids = [
      ...new Set([...(extraIds || []), ...linked.map((r) => r.productId)]),
    ];
    if (!ids.length) return;
    await client.product.updateMany({
      where: {
        id: { in: ids },
        status: ProductStatus.DRAFT,
      },
      data: { status: ProductStatus.PUBLISHED },
    });
  }

  /**
   * Lock slug after first LIVE (or SCHEDULED go-live). Prevents public URL churn.
   */
  private isSlugLocked(status: CollectionStatus) {
    return (
      status === CollectionStatus.LIVE ||
      status === CollectionStatus.SCHEDULED ||
      status === CollectionStatus.ARCHIVED
    );
  }

  /**
   * CSV import: create DRAFT products and link to collection.
   * Columns: name,slug,price,compareAt,sizes,category,fabric,description,imageUrl
   */
  async importProductsCsv(collectionId: string, csv: string) {
    await this.getAdmin(collectionId);
    const lines = csv
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      throw new BadRequestException('CSV needs a header row and at least one data row');
    }

    const header = this.parseCsvLine(lines[0]).map((h) =>
      h.trim().toLowerCase(),
    );
    const idx = (name: string) => header.indexOf(name);

    const createdIds: string[] = [];
    const missingImages: { id: string; name: string; slug: string }[] = [];
    const errors: { row: number; message: string }[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = this.parseCsvLine(lines[i]);
      const get = (name: string) => {
        const j = idx(name);
        return j >= 0 ? (cols[j] ?? '').trim() : '';
      };
      try {
        const name = get('name');
        if (!name) throw new Error('name is required');
        const category = get('category') || 'Uncategorized';
        const priceRaw = get('price');
        const pricePaise = Math.round(Number(priceRaw) * 100);
        if (!Number.isFinite(pricePaise) || pricePaise < 0) {
          throw new Error('price must be a number (INR)');
        }
        const compareRaw = get('compareat') || get('compare_at');
        const compareAtPaise = compareRaw
          ? Math.round(Number(compareRaw) * 100)
          : null;
        const sizesRaw = get('sizes') || 'M';
        const sizes = sizesRaw
          .split(/[,|]/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (!sizes.length) throw new Error('sizes required');

        let slug =
          get('slug') ||
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
        if (!slug) slug = `product-${Date.now()}-${i}`;

        const existing = await this.prisma.product.findUnique({
          where: { slug },
          select: { id: true },
        });
        if (existing) {
          throw new Error(`slug already exists: ${slug}`);
        }

        const imageUrl = get('imageurl') || get('image_url');
        const fabric = get('fabric') || null;
        const description = get('description') || '';

        const product = await this.prisma.product.create({
          data: {
            slug,
            name,
            description,
            category,
            categories: [category],
            fabric,
            fabrics: fabric ? [fabric] : [],
            status: ProductStatus.DRAFT,
            pricePaise,
            compareAtPaise:
              compareAtPaise != null && Number.isFinite(compareAtPaise)
                ? compareAtPaise
                : null,
            variants: {
              create: sizes.map((size) => ({
                size,
                sku: `${slug}-${size}`.toUpperCase().slice(0, 64),
                onHand: 0,
                reserved: 0,
                lowStockAt: 2,
              })),
            },
            ...(imageUrl
              ? {
                  images: {
                    create: [{ url: imageUrl, alt: name, sortOrder: 0 }],
                  },
                }
              : {}),
          },
        });
        createdIds.push(product.id);
        if (!imageUrl) {
          missingImages.push({
            id: product.id,
            name,
            slug,
          });
        }
      } catch (e) {
        errors.push({
          row: i + 1,
          message: e instanceof Error ? e.message : String(e),
        });
      }
    }

    if (createdIds.length) {
      const existing = await this.prisma.collectionProduct.findMany({
        where: { collectionId },
        select: { productId: true, sortOrder: true },
        orderBy: { sortOrder: 'asc' },
      });
      const start = existing.length
        ? Math.max(...existing.map((e) => e.sortOrder)) + 1
        : 0;
      await this.prisma.collectionProduct.createMany({
        data: createdIds.map((productId, i) => ({
          collectionId,
          productId,
          sortOrder: start + i,
        })),
        skipDuplicates: true,
      });

      // Merge into draftJson.productIds when a draft exists
      const row = await this.prisma.collection.findUnique({
        where: { id: collectionId },
        select: { draftJson: true, products: { select: { productId: true } } },
      });
      if (row?.draftJson && typeof row.draftJson === 'object') {
        const draft = row.draftJson as CollectionDraftPayload;
        const prior =
          draft.productIds ||
          row.products.map((p) => p.productId);
        const merged = [...prior];
        for (const id of createdIds) {
          if (!merged.includes(id)) merged.push(id);
        }
        await this.prisma.collection.update({
          where: { id: collectionId },
          data: {
            draftJson: {
              ...(draft as object),
              productIds: merged,
            } as Prisma.InputJsonValue,
          },
        });
      }
    }

    return {
      created: createdIds.length,
      productIds: createdIds,
      missingImages,
      errors,
    };
  }

  private parseCsvLine(line: string): string[] {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  async create(data: {
    title: string;
    slug?: string;
    subtitle?: string | null;
    status?: CollectionStatus;
    periodCode?: string | null;
    previewPath?: string | null;
    publishAt?: string | null;
    featuredOnHome?: boolean;
    coverImageUrl?: string | null;
    heroImageUrl?: string | null;
    mobileHeroImageUrl?: string | null;
    sectionsJson?: Prisma.InputJsonValue;
    lookJson?: Prisma.InputJsonValue;
    navLabel?: string | null;
    sortOrder?: number;
    productIds?: string[];
  }) {
    const title = data.title.trim();
    if (!title) throw new BadRequestException('Title required');
    const slug =
      (data.slug?.trim() ||
        title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')) || 'collection';
    const periodCode = this.normalizePeriodCode(data.periodCode);
    const previewPath =
      data.previewPath !== undefined
        ? this.normalizePreviewPath(data.previewPath)
        : null;
    const editToken = this.newEditToken();

    let status = data.status ?? CollectionStatus.DRAFT;
    const publishAt = data.publishAt ? new Date(data.publishAt) : null;
    if (
      status === CollectionStatus.LIVE &&
      publishAt &&
      publishAt.getTime() > Date.now()
    ) {
      status = CollectionStatus.SCHEDULED;
    }

    const wantFeature = Boolean(data.featuredOnHome);

    const collection = await this.prisma.collection.create({
      data: {
        title,
        slug,
        subtitle: data.subtitle?.trim() || null,
        status,
        periodCode,
        previewPath,
        editToken,
        editTokenAt: new Date(),
        publishAt,
        featuredOnHome: wantFeature,
        coverImageUrl: data.coverImageUrl || null,
        heroImageUrl: data.heroImageUrl || null,
        mobileHeroImageUrl: data.mobileHeroImageUrl || null,
        sectionsJson: data.sectionsJson ?? [],
        lookJson: data.lookJson ?? {},
        navLabel: data.navLabel?.trim() || null,
        sortOrder: data.sortOrder ?? 0,
      },
    });

    if (data.productIds?.length) {
      await this.setProducts(collection.id, data.productIds);
    }

    if (status === CollectionStatus.LIVE && wantFeature) {
      await this.claimHomeFeature(collection.id);
    }

    if (
      status === CollectionStatus.LIVE ||
      status === CollectionStatus.SCHEDULED
    ) {
      await this.publishCollectionProducts(collection.id, data.productIds);
    }

    return this.getAdmin(collection.id);
  }

  async update(
    id: string,
    data: {
      title?: string;
      slug?: string;
      subtitle?: string | null;
      status?: CollectionStatus;
      periodCode?: string | null;
      previewPath?: string | null;
      publishAt?: string | null;
      featuredOnHome?: boolean;
      coverImageUrl?: string | null;
      heroImageUrl?: string | null;
      mobileHeroImageUrl?: string | null;
      sectionsJson?: Prisma.InputJsonValue;
      lookJson?: Prisma.InputJsonValue;
      navLabel?: string | null;
      sortOrder?: number;
      productIds?: string[];
    },
  ) {
    const existing = await this.getAdmin(id);
    if (
      data.slug !== undefined &&
      data.slug.trim() !== existing.slug &&
      this.isSlugLocked(existing.status)
    ) {
      throw new BadRequestException(
        'Slug is locked after the collection first goes LIVE',
      );
    }
    let nextStatus = data.status;
    const publishAt =
      data.publishAt !== undefined
        ? data.publishAt
          ? new Date(data.publishAt)
          : null
        : undefined;
    if (
      nextStatus === CollectionStatus.LIVE &&
      ((publishAt && publishAt.getTime() > Date.now()) ||
        (publishAt === undefined &&
          existing.publishAt &&
          existing.publishAt.getTime() > Date.now()))
    ) {
      nextStatus = CollectionStatus.SCHEDULED;
    }

    await this.prisma.collection.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title.trim() } : {}),
        ...(data.slug !== undefined ? { slug: data.slug.trim() } : {}),
        ...(data.subtitle !== undefined
          ? { subtitle: data.subtitle?.trim() || null }
          : {}),
        ...(nextStatus !== undefined ? { status: nextStatus } : {}),
        ...(data.periodCode !== undefined
          ? { periodCode: this.normalizePeriodCode(data.periodCode) }
          : {}),
        ...(data.previewPath !== undefined
          ? { previewPath: this.normalizePreviewPath(data.previewPath) }
          : {}),
        ...(publishAt !== undefined ? { publishAt } : {}),
        ...(data.featuredOnHome !== undefined
          ? { featuredOnHome: Boolean(data.featuredOnHome) }
          : {}),
        ...(data.coverImageUrl !== undefined
          ? { coverImageUrl: data.coverImageUrl || null }
          : {}),
        ...(data.heroImageUrl !== undefined
          ? { heroImageUrl: data.heroImageUrl || null }
          : {}),
        ...(data.mobileHeroImageUrl !== undefined
          ? { mobileHeroImageUrl: data.mobileHeroImageUrl || null }
          : {}),
        ...(data.sectionsJson !== undefined
          ? { sectionsJson: data.sectionsJson }
          : {}),
        ...(data.lookJson !== undefined ? { lookJson: data.lookJson } : {}),
        ...(data.navLabel !== undefined
          ? { navLabel: data.navLabel?.trim() || null }
          : {}),
        ...(data.sortOrder !== undefined ? { sortOrder: data.sortOrder } : {}),
      },
    });
    if (data.productIds) {
      await this.setProducts(id, data.productIds);
    }

    const statusAfter = nextStatus ?? existing.status;
    if (
      data.featuredOnHome &&
      statusAfter === CollectionStatus.LIVE
    ) {
      await this.claimHomeFeature(id);
    }
    if (
      statusAfter === CollectionStatus.LIVE ||
      statusAfter === CollectionStatus.SCHEDULED
    ) {
      await this.publishCollectionProducts(id, data.productIds);
    }

    return this.getAdmin(id);
  }

  private normalizePeriodCode(raw?: string | null) {
    if (raw === undefined || raw === null) return null;
    const code = raw.trim().toUpperCase();
    return code || null;
  }

  private async setProducts(
    collectionId: string,
    productIds: string[],
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    await client.collectionProduct.deleteMany({ where: { collectionId } });
    if (!productIds.length) return;
    await client.collectionProduct.createMany({
      data: productIds.map((productId, i) => ({
        collectionId,
        productId,
        sortOrder: i,
      })),
    });
  }

  async remove(id: string) {
    await this.getAdmin(id);
    await this.prisma.collection.delete({ where: { id } });
    return { ok: true };
  }

  private async maybePromoteScheduled<
    T extends {
      id: string;
      status: string;
      publishAt: Date | null;
      featuredOnHome?: boolean;
    },
  >(row: T): Promise<T> {
    if (
      row.status === CollectionStatus.SCHEDULED &&
      row.publishAt &&
      row.publishAt.getTime() <= Date.now()
    ) {
      await this.prisma.$transaction(async (tx) => {
        await tx.collection.update({
          where: { id: row.id },
          data: { status: CollectionStatus.LIVE },
        });
        if (row.featuredOnHome) {
          await this.claimHomeFeature(row.id, tx);
        }
        await this.publishCollectionProducts(row.id, undefined, tx);
      });
      return { ...row, status: CollectionStatus.LIVE };
    }
    return row;
  }

  async getFeaturedPublic(marketHandle?: string) {
    await this.promoteDueScheduled();
    const featured = await this.prisma.collection.findFirst({
      where: { status: CollectionStatus.LIVE, featuredOnHome: true },
      orderBy: [{ publishAt: 'desc' }, { createdAt: 'desc' }],
      include: this.publicInclude(),
    });
    if (featured) return this.toPublic(featured, { marketHandle });
    const latest = await this.prisma.collection.findFirst({
      where: { status: CollectionStatus.LIVE },
      orderBy: [{ publishAt: 'desc' }, { createdAt: 'desc' }],
      include: this.publicInclude(),
    });
    return latest ? this.toPublic(latest, { marketHandle }) : null;
  }

  listPublic(marketHandle?: string) {
    return this.promoteDueScheduled().then(() =>
      this.prisma.collection
        .findMany({
          where: {
            status: {
              in: [CollectionStatus.LIVE, CollectionStatus.ARCHIVED],
            },
          },
          orderBy: [{ publishAt: 'desc' }, { sortOrder: 'asc' }],
          include: this.publicInclude(),
        })
        .then((rows) =>
          Promise.all(rows.map((r) => this.toPublic(r, { marketHandle }))),
        ),
    );
  }

  async getBySlugPublic(slug: string, marketHandle?: string) {
    await this.promoteDueScheduled();
    const key = slug.trim();
    const row = await this.prisma.collection.findFirst({
      where: {
        status: { in: [CollectionStatus.LIVE, CollectionStatus.ARCHIVED] },
        OR: [
          { slug: key },
          { periodCode: { equals: key, mode: 'insensitive' } },
        ],
      },
      include: this.publicInclude(),
    });
    if (!row) throw new NotFoundException('Collection not found');
    return this.toPublic(row, { marketHandle });
  }

  /**
   * Shop PLP banner — match by slug or period code, skip products/siblings.
   */
  async getBannerPublic(slugOrPeriod: string) {
    await this.promoteDueScheduled();
    const key = slugOrPeriod.trim();
    if (!key) throw new NotFoundException('Collection not found');
    const row = await this.prisma.collection.findFirst({
      where: {
        status: { in: [CollectionStatus.LIVE, CollectionStatus.ARCHIVED] },
        OR: [
          { slug: key },
          { periodCode: { equals: key, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        slug: true,
        title: true,
        subtitle: true,
        status: true,
        periodCode: true,
        publishAt: true,
        featuredOnHome: true,
        coverImageUrl: true,
        heroImageUrl: true,
        mobileHeroImageUrl: true,
        sectionsJson: true,
        lookJson: true,
        navLabel: true,
      },
    });
    if (!row) throw new NotFoundException('Collection not found');
    return this.toPublic(
      { ...row, products: [] },
      { marketHandle: undefined, skipSiblings: true },
    );
  }

  /** Cron + public reads — promote due SCHEDULED → LIVE. */
  async promoteDueScheduled(): Promise<number> {
    const due = await this.prisma.collection.findMany({
      where: {
        status: CollectionStatus.SCHEDULED,
        publishAt: { lte: new Date() },
      },
      select: { id: true, featuredOnHome: true },
    });
    for (const row of due) {
      await this.prisma.$transaction(async (tx) => {
        await tx.collection.update({
          where: { id: row.id },
          data: { status: CollectionStatus.LIVE },
        });
        if (row.featuredOnHome) {
          await this.claimHomeFeature(row.id, tx);
        }
        await this.publishCollectionProducts(row.id, undefined, tx);
      });
    }
    return due.length;
  }

  /** Only one LIVE collection is featured on home. */
  private async claimHomeFeature(
    id: string,
    client: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    await client.collection.updateMany({
      where: { featuredOnHome: true, NOT: { id } },
      data: { featuredOnHome: false },
    });
    await client.collection.update({
      where: { id },
      data: { featuredOnHome: true },
    });
  }

  private publicInclude() {
    return {
      products: {
        orderBy: { sortOrder: 'asc' as const },
        include: {
          product: {
            include: {
              images: { orderBy: { sortOrder: 'asc' as const } },
              variants: true,
              badgeLinks: { include: { badge: true } },
            },
          },
        },
      },
    };
  }

  private async toPublic(
    row: {
      id: string;
      slug: string;
      title: string;
      subtitle: string | null;
      status: string;
      periodCode: string | null;
      publishAt: Date | null;
      featuredOnHome: boolean;
      coverImageUrl: string | null;
      heroImageUrl: string | null;
      mobileHeroImageUrl: string | null;
      sectionsJson: unknown;
      lookJson: unknown;
      draftJson?: unknown;
      navLabel: string | null;
      products: Array<{
        product: {
          id: string;
          name: string;
          slug: string;
          status: string;
          pricePaise: number;
          compareAtPaise: number | null;
          images: { url: string }[];
          variants?: { size: string; onHand: number; reserved: number }[];
          badgeLinks?: {
            badge: { slug: string; label: string; iconUrl: string | null };
          }[];
        };
      }>;
    },
    opts?: {
      includeUnpublished?: boolean;
      useDraft?: boolean;
      marketHandle?: string;
      skipSiblings?: boolean;
    },
  ) {
    const draft =
      opts?.useDraft && row.draftJson && typeof row.draftJson === 'object'
        ? (row.draftJson as CollectionDraftPayload)
        : null;

    const title = draft?.title?.trim() || row.title;
    const subtitle =
      draft?.subtitle !== undefined ? draft.subtitle : row.subtitle;
    const periodCode =
      draft?.periodCode !== undefined ? draft.periodCode : row.periodCode;
    const navLabel =
      draft?.navLabel !== undefined ? draft.navLabel : row.navLabel;
    const coverImageUrl =
      draft?.coverImageUrl !== undefined
        ? draft.coverImageUrl
        : row.coverImageUrl;
    const heroImageUrl =
      draft?.heroImageUrl !== undefined
        ? draft.heroImageUrl
        : row.heroImageUrl;
    const mobileHeroImageUrl =
      draft?.mobileHeroImageUrl !== undefined
        ? draft.mobileHeroImageUrl
        : row.mobileHeroImageUrl;
    const sections = draft?.sectionsJson ?? row.sectionsJson ?? [];
    const look = draft?.lookJson ?? row.lookJson ?? {};

    const productsRaw = opts?.includeUnpublished
      ? row.products
      : row.products.filter((p) => p.product.status === 'PUBLISHED');

    let products = productsRaw;
    if (draft?.productIds?.length) {
      const byId = new Map(
        productsRaw.map((p) => [p.product.id, p] as const),
      );
      const ordered = draft.productIds
        .map((id) => byId.get(id))
        .filter(Boolean) as typeof productsRaw;
      const rest = productsRaw.filter(
        (p) => !draft.productIds!.includes(p.product.id),
      );
      products = [...ordered, ...rest];
    }

    const presentment = new Map<
      string,
      { pricePaise: number; compareAtPaise: number | null }
    >();
    let presentmentCurrency: string | undefined;
    if (opts?.marketHandle) {
      const market = await this.markets.resolve(opts.marketHandle);
      if (market) {
        presentmentCurrency = market.currencyCode?.toUpperCase();
        const overrides = await this.markets.productPriceMap(
          products.map((p) => p.product.id),
          market.id,
        );
        for (const p of products) {
          const resolved = this.markets.resolveProductPrice({
            basePricePaise: p.product.pricePaise,
            baseCompareAtPaise: p.product.compareAtPaise,
            market,
            manualOverride: overrides.get(p.product.id) ?? null,
          });
          presentment.set(p.product.id, {
            pricePaise: resolved.pricePaise,
            compareAtPaise: resolved.compareAtPaise,
          });
        }
      }
    }

    const siblings = opts?.skipSiblings
      ? []
      : await this.prisma.collection.findMany({
          where: {
            status: CollectionStatus.LIVE,
            NOT: { id: row.id },
          },
          orderBy: [{ publishAt: 'desc' }, { createdAt: 'desc' }],
          select: {
            slug: true,
            title: true,
            subtitle: true,
            periodCode: true,
            navLabel: true,
            coverImageUrl: true,
            heroImageUrl: true,
            mobileHeroImageUrl: true,
            sectionsJson: true,
            _count: { select: { products: true } },
          },
        });

    return {
      id: row.id,
      slug: row.slug,
      title,
      subtitle,
      status: row.status,
      periodCode,
      publishAt: row.publishAt,
      featuredOnHome: row.featuredOnHome,
      coverImageUrl,
      heroImageUrl,
      mobileHeroImageUrl,
      sections,
      look,
      navLabel: navLabel || title,
      otherCollections: siblings.map((s) => ({
        slug: s.slug,
        title: s.title,
        subtitle: s.subtitle,
        periodCode: s.periodCode,
        navLabel: s.navLabel,
        coverImageUrl: s.coverImageUrl || s.heroImageUrl,
        heroImageUrl: s.heroImageUrl,
        mobileHeroImageUrl: s.mobileHeroImageUrl,
        stillImageUrl: siblingStill(s.sectionsJson),
        productCount: s._count.products,
      })),
      products: products.map((p) => {
        const priced = presentment.get(p.product.id);
        const pricePaise = priced?.pricePaise ?? p.product.pricePaise;
        const compareAtPaise =
          priced?.compareAtPaise ?? p.product.compareAtPaise;
        return {
        id: p.product.id,
        name: p.product.name,
        slug: p.product.slug,
        price: pricePaise / 100,
        compareAt: compareAtPaise ? compareAtPaise / 100 : null,
        currencyCode: presentmentCurrency,
        images: p.product.images.map((i) => i.url),
        sizes: (p.product.variants ?? []).map((v) => v.size),
        stock: Object.fromEntries(
          (p.product.variants ?? []).map((v) => [
            v.size,
            Math.max(0, v.onHand - v.reserved),
          ]),
        ),
        badges: (p.product.badgeLinks ?? []).map((b) => ({
          slug: b.badge.slug,
          label: b.badge.label,
          iconUrl: b.badge.iconUrl,
        })),
      };
      }),
    };
  }
}
