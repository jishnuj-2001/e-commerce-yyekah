import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CatalogOptionType,
  ProductStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../alerts/alerts.service';

const productInclude = {
  images: { orderBy: { sortOrder: 'asc' as const } },
  variants: { orderBy: { size: 'asc' as const } },
  attributes: {
    include: { definition: true },
    orderBy: { definition: { sortOrder: 'asc' as const } },
  },
  modelLinks: {
    include: { model: true },
    orderBy: { sortOrder: 'asc' as const },
  },
  badgeLinks: {
    include: { badge: true },
    orderBy: { badge: { sortOrder: 'asc' as const } },
  },
  metaobjectLinks: {
    include: {
      metaobject: { include: { definition: true } },
    },
    orderBy: { sortOrder: 'asc' as const },
  },
  collectionLinks: {
    include: {
      collection: {
        select: {
          id: true,
          slug: true,
          title: true,
          status: true,
          periodCode: true,
        },
      },
    },
    orderBy: { sortOrder: 'asc' as const },
  },
} satisfies Prisma.ProductInclude;

type ModelLinkInput = {
  modelId: string;
  wearingSize?: string | null;
  fitNote?: string | null;
  sortOrder?: number;
};

type AttrInput = { key: string; values: string[] };

type DraftImageUrl = { url: string; sortOrder?: number; alt?: string };

/** Snapshot stored in Product.draftJson while live status is PUBLISHED. */
export type ProductDraftPayload = {
  name?: string;
  slug?: string;
  description?: string;
  categories?: string[];
  care?: string | null;
  measurementsJson?: unknown;
  pricePaise?: number;
  compareAtPaise?: number | null;
  hsnCode?: string | null;
  gstRateBps?: number;
  isOriginal?: boolean;
  metaobjectIds?: string[];
  editionIds?: string[];
  modelLinks?: ModelLinkInput[];
  lookProductIds?: string[] | null;
  imageUrls?: DraftImageUrl[];
};

/** Line badges are never stored — Originals/Selects come from isOriginal. */
const LINE_BADGE_TOKENS = new Set([
  'ORIGINAL',
  'ORIGINALS',
  'SELECT',
  'SELECTS',
]);

/** Manual promo chips removed — ribbons are computed on read (New / Best seller). */
export const PROMO_BADGE_VALUES = ['NEW', 'BESTSELLER'] as const;

export function normalizePromoBadges(
  _badges?: string[] | null,
  _legacyBadge?: string | null,
): string[] {
  // Do not persist manual promo ribbons; storefront/admin compute them.
  return [];
}

function uniqLabels(values?: string[] | null, fallback?: string | null): string[] {
  const out: string[] = [];
  for (const raw of [
    ...(Array.isArray(values) ? values : []),
    ...(fallback?.trim() ? [fallback.trim()] : []),
  ]) {
    const v = String(raw || "").trim();
    if (!v) continue;
    if (!out.some((x) => x.toLowerCase() === v.toLowerCase())) out.push(v);
  }
  return out;
}

function taxonomyBundle(input: {
  category?: string | null;
  categories?: string[] | null;
  collection?: string | null;
  collections?: string[] | null;
  occasion?: string | null;
  occasions?: string[] | null;
  color?: string | null;
  colors?: string[] | null;
  fabric?: string | null;
  fabrics?: string[] | null;
  audience?: string | null;
  audiences?: string[] | null;
  fit?: string | null;
  fits?: string[] | null;
  /** Clear legacy Collection / Occasion / Color taxonomy strings. */
  clearLegacyTaxonomy?: boolean;
}) {
  const categories = uniqLabels(input.categories, input.category);
  const fabrics = uniqLabels(input.fabrics, input.fabric);
  const audiences = uniqLabels(input.audiences, input.audience);
  const fits = uniqLabels(input.fits, input.fit);
  const clearLegacy = input.clearLegacyTaxonomy === true;
  const collections = clearLegacy
    ? []
    : uniqLabels(input.collections, input.collection);
  const occasions = clearLegacy
    ? []
    : uniqLabels(input.occasions, input.occasion);
  const colors = clearLegacy ? [] : uniqLabels(input.colors, input.color);
  return {
    categories,
    collections,
    occasions,
    colors,
    fabrics,
    audiences,
    fits,
    category: categories[0] || "",
    collection: collections[0] || null,
    occasion: occasions[0] || null,
    color: colors[0] || null,
    fabric: fabrics[0] || null,
    audience: audiences[0] || null,
    fit: fits[0] || null,
  };
}

@Injectable()
export class AdminCatalogService {
  private masterSeeded = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private mapProduct<
    T extends {
      draftJson?: unknown;
      attributes?: {
        definition: { key: string; label: string; multi: boolean };
        valuesJson: unknown;
      }[];
    },
  >(product: T) {
    const attributes =
      product.attributes?.map((a) => ({
        key: a.definition.key,
        label: a.definition.label,
        multi: a.definition.multi,
        values: Array.isArray(a.valuesJson)
          ? (a.valuesJson as string[])
          : [],
      })) ?? [];
    const { draftJson, ...rest } = product;
    const hasPendingDraft = draftJson != null;
    return {
      ...rest,
      attributes,
      hasPendingDraft,
      ...(hasPendingDraft ? { draft: draftJson } : {}),
    };
  }

  private normalizeDraftImageUrls(
    raw?: DraftImageUrl[] | null,
  ): DraftImageUrl[] | undefined {
    if (raw === undefined) return undefined;
    if (!Array.isArray(raw)) return [];
    return raw
      .map((img, i) => ({
        url: String(img?.url || '').trim(),
        alt: img?.alt?.trim() || undefined,
        sortOrder:
          typeof img?.sortOrder === 'number' ? img.sortOrder : i,
      }))
      .filter((img) => img.url);
  }

  private buildDraftSnapshot(
    existing: {
      name: string;
      slug: string;
      description: string;
      categories: string[];
      care: string | null;
      measurementsJson: unknown;
      pricePaise: number;
      compareAtPaise: number | null;
      hsnCode: string | null;
      gstRateBps: number;
      isOriginal: boolean;
      lookProductIds: unknown;
      images: { url: string; alt: string | null; sortOrder: number }[];
      metaobjectLinks?: { metaobjectId: string; sortOrder: number }[];
      collectionLinks?: { collectionId: string; sortOrder: number }[];
      modelLinks?: {
        modelId: string;
        wearingSize: string | null;
        fitNote: string | null;
        sortOrder: number;
      }[];
    },
    body: ProductDraftPayload,
  ): Prisma.InputJsonValue {
    const imageUrls =
      this.normalizeDraftImageUrls(body.imageUrls) ??
      existing.images.map((img) => ({
        url: img.url,
        alt: img.alt || undefined,
        sortOrder: img.sortOrder,
      }));
    const metaobjectIds =
      body.metaobjectIds !== undefined
        ? body.metaobjectIds
        : (existing.metaobjectLinks || [])
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((l) => l.metaobjectId);
    const editionIds =
      body.editionIds !== undefined
        ? body.editionIds
        : (existing.collectionLinks || [])
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((l) => l.collectionId);
    const modelLinks =
      body.modelLinks !== undefined
        ? body.modelLinks
        : (existing.modelLinks || []).map((l) => ({
            modelId: l.modelId,
            wearingSize: l.wearingSize,
            fitNote: l.fitNote,
            sortOrder: l.sortOrder,
          }));
    const lookProductIds =
      body.lookProductIds !== undefined
        ? body.lookProductIds
        : existing.lookProductIds;

    return {
      name: body.name?.trim() || existing.name,
      slug: body.slug?.trim() || existing.slug,
      description:
        body.description !== undefined
          ? body.description
          : existing.description,
      categories:
        body.categories !== undefined
          ? uniqLabels(body.categories)
          : existing.categories?.length
            ? existing.categories
            : [],
      care:
        body.care !== undefined ? body.care?.trim() || null : existing.care,
      measurementsJson:
        (body.measurementsJson !== undefined
          ? body.measurementsJson
          : existing.measurementsJson) as Prisma.InputJsonValue | null,
      pricePaise:
        body.pricePaise !== undefined
          ? body.pricePaise
          : existing.pricePaise,
      compareAtPaise:
        body.compareAtPaise !== undefined
          ? body.compareAtPaise
          : existing.compareAtPaise,
      hsnCode:
        body.hsnCode !== undefined
          ? body.hsnCode?.trim() || null
          : existing.hsnCode,
      gstRateBps:
        body.gstRateBps !== undefined
          ? body.gstRateBps
          : existing.gstRateBps,
      isOriginal:
        body.isOriginal !== undefined
          ? Boolean(body.isOriginal)
          : existing.isOriginal,
      metaobjectIds,
      editionIds,
      modelLinks,
      lookProductIds: lookProductIds as Prisma.InputJsonValue | null,
      imageUrls,
    };
  }

  async list(params?: {
    status?: ProductStatus;
    q?: string;
    category?: string;
    collection?: string;
    isOriginal?: boolean;
    page?: number;
    pageSize?: number;
    sort?: 'updated' | 'name' | 'price_asc' | 'price_desc';
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 20));
    const where: Prisma.ProductWhereInput = {};
    if (params?.status) where.status = params.status;
    if (params?.category?.trim()) {
      const c = params.category.trim();
      where.OR = [
        ...(Array.isArray(where.OR) ? where.OR : []),
        { category: c },
        { categories: { has: c } },
      ];
    }
    if (params?.collection?.trim()) {
      const c = params.collection.trim();
      where.AND = [
        ...((where.AND as Prisma.ProductWhereInput[]) || []),
        {
          OR: [{ collection: c }, { collections: { has: c } }],
        },
      ];
    }
    if (typeof params?.isOriginal === 'boolean') {
      where.isOriginal = params.isOriginal;
    }
    if (params?.q?.trim()) {
      const q = params.q.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { slug: { contains: q, mode: 'insensitive' } },
        { category: { contains: q, mode: 'insensitive' } },
        { collection: { contains: q, mode: 'insensitive' } },
      ];
    }
    const orderBy: Prisma.ProductOrderByWithRelationInput =
      params?.sort === 'name'
        ? { name: 'asc' }
        : params?.sort === 'price_asc'
          ? { pricePaise: 'asc' }
          : params?.sort === 'price_desc'
            ? { pricePaise: 'desc' }
            : { updatedAt: 'desc' };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        include: productInclude,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items: items.map((p) => this.mapProduct(p)),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async get(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: productInclude,
    });
    if (!product) throw new NotFoundException('Product not found');
    return this.mapProduct(product);
  }

  private productSkuCode(productId: string) {
    const alnum = productId.replace(/[^a-zA-Z0-9]/g, '');
    return (alnum.slice(-8) || alnum || 'ITEM').toUpperCase();
  }

  private sizeSkuPart(size: string) {
    return (
      size
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '')
        .slice(0, 12) || 'OS'
    );
  }

  async uniqueSku(base: string, excludeVariantId?: string) {
    let candidate = base.slice(0, 48);
    let n = 2;
    for (;;) {
      const existing = await this.prisma.productVariant.findUnique({
        where: { sku: candidate },
      });
      if (!existing || existing.id === excludeVariantId) return candidate;
      candidate = `${base.slice(0, 44)}-${n}`;
      n += 1;
      if (n > 99) {
        candidate = `${base.slice(0, 36)}-${Date.now().toString(36).toUpperCase()}`;
        return candidate;
      }
    }
  }

  /** SKU = YYK-{productCode}-{SIZE} — unique product token + size. */
  async resolveSku(
    productId: string,
    size: string,
    sku?: string,
    excludeVariantId?: string,
  ) {
    const trimmed = sku?.trim();
    if (trimmed) {
      return this.uniqueSku(trimmed.toUpperCase(), excludeVariantId);
    }
    const base = `YYK-${this.productSkuCode(productId)}-${this.sizeSkuPart(size)}`;
    return this.uniqueSku(base, excludeVariantId);
  }

  private async syncModelLinks(productId: string, links?: ModelLinkInput[]) {
    if (links === undefined) return;
    const cleaned = links
      .map((l, i) => ({
        modelId: String(l.modelId || '').trim(),
        wearingSize: l.wearingSize?.trim() || null,
        fitNote: l.fitNote?.trim() || null,
        sortOrder: typeof l.sortOrder === 'number' ? l.sortOrder : i,
      }))
      .filter((l) => l.modelId);
    const seen = new Set<string>();
    const unique = cleaned.filter((l) => {
      if (seen.has(l.modelId)) return false;
      seen.add(l.modelId);
      return true;
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.productModel.deleteMany({ where: { productId } });
      if (unique.length) {
        await tx.productModel.createMany({
          data: unique.map((l) => ({
            productId,
            modelId: l.modelId,
            wearingSize: l.wearingSize,
            fitNote: l.fitNote,
            sortOrder: l.sortOrder,
          })),
        });
      }
    });
  }

  private async syncBadgeLinks(productId: string, badgeIds?: string[]) {
    if (badgeIds === undefined) return;
    const unique = [
      ...new Set(badgeIds.map((id) => String(id || '').trim()).filter(Boolean)),
    ];
    await this.prisma.$transaction(async (tx) => {
      await tx.productBadge.deleteMany({ where: { productId } });
      if (unique.length) {
        await tx.productBadge.createMany({
          data: unique.map((badgeId) => ({ productId, badgeId })),
        });
      }
    });
  }

  /** Link product to seasonal Editions (Collection rows). */
  private async syncEditionLinks(productId: string, editionIds?: string[]) {
    if (editionIds === undefined) return;
    const unique = [
      ...new Set(
        editionIds.map((id) => String(id || '').trim()).filter(Boolean),
      ),
    ];
    await this.prisma.$transaction(async (tx) => {
      await tx.collectionProduct.deleteMany({ where: { productId } });
      if (unique.length) {
        await tx.collectionProduct.createMany({
          data: unique.map((collectionId, i) => ({
            collectionId,
            productId,
            sortOrder: i,
          })),
        });
      }
    });
  }

  private async syncMetaobjectLinks(
    productId: string,
    metaobjectIds?: string[],
  ) {
    if (metaobjectIds === undefined) return;
    const unique = [
      ...new Set(
        metaobjectIds.map((id) => String(id || '').trim()).filter(Boolean),
      ),
    ];
    await this.prisma.$transaction(async (tx) => {
      await tx.productMetaobjectLink.deleteMany({ where: { productId } });
      if (unique.length) {
        await tx.productMetaobjectLink.createMany({
          data: unique.map((metaobjectId, i) => ({
            productId,
            metaobjectId,
            sortOrder: i,
          })),
        });
      }
    });

    // Derive filterable attributes from metaobject facetKey (e.g. audience → gender)
    if (!unique.length) return;
    const entries = await this.prisma.metaobject.findMany({
      where: { id: { in: unique } },
      include: { definition: true },
    });
    const facetAttrs: AttrInput[] = [];
    for (const e of entries) {
      const key = e.definition.facetKey?.trim();
      if (!key) continue;
      facetAttrs.push({ key, values: [e.title] });
    }
    if (facetAttrs.length) {
      const existing = await this.prisma.productAttribute.findMany({
        where: { productId },
        include: { definition: true },
      });
      const merged: AttrInput[] = existing
        .filter(
          (a) =>
            !facetAttrs.some(
              (f) => f.key.toLowerCase() === a.definition.key.toLowerCase(),
            ),
        )
        .map((a) => ({
          key: a.definition.key,
          values: Array.isArray(a.valuesJson)
            ? (a.valuesJson as string[])
            : [],
        }));
      await this.syncAttributes(productId, [...merged, ...facetAttrs]);
    }
  }

  private async syncAttributes(productId: string, attrs?: AttrInput[]) {
    if (attrs === undefined) return;

    await this.prisma.productAttributeValue.deleteMany({
      where: { productId },
    });
    await this.prisma.productAttribute.deleteMany({ where: { productId } });

    for (const row of attrs) {
      const key = row.key.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      if (!key || !row.values?.length) continue;
      const values = [
        ...new Set(row.values.map((v) => v.trim()).filter(Boolean)),
      ];
      if (!values.length) continue;

      let def = await this.prisma.attributeDefinition.findUnique({
        where: { key },
      });
      if (!def) {
        def = await this.prisma.attributeDefinition.create({
          data: {
            key,
            label: row.key.trim().replace(/_/g, ' '),
            multi: true,
            uiType: 'MULTI_SELECT',
          },
        });
      }

      if (def.uiType !== 'TEXT' && def.uiType !== 'BOOLEAN') {
        const options = await this.prisma.attributeOption.findMany({
          where: { definitionId: def.id, active: true },
        });
        if (options.length) {
          const allowed = new Set([
            ...options.map((o) => o.value),
            ...options.map((o) => o.label),
          ]);
          const invalid = values.filter((v) => !allowed.has(v));
          if (invalid.length) {
            throw new BadRequestException(
              `Invalid ${def.label} value(s): ${invalid.join(', ')}`,
            );
          }
        }
        // Prefer option.value over label when matching
        const byLabel = new Map(
          (
            await this.prisma.attributeOption.findMany({
              where: { definitionId: def.id },
            })
          ).map((o) => [o.label, o.value]),
        );
        for (let i = 0; i < values.length; i++) {
          if (byLabel.has(values[i])) values[i] = byLabel.get(values[i])!;
        }
      }

      if (!def.multi && values.length > 1) {
        values.splice(1);
      }

      const attr = await this.prisma.productAttribute.create({
        data: {
          productId,
          definitionId: def.id,
          valuesJson: values,
        },
      });

      await this.prisma.productAttributeValue.createMany({
        data: values.map((value) => ({
          productId,
          attributeId: attr.id,
          definitionId: def!.id,
          value,
        })),
      });
    }

    await this.applyAttributeMirrors(productId, attrs);
  }

  /** Keep Product.fabric/color/occasion in sync with attribute values (labels). */
  private async applyAttributeMirrors(
    productId: string,
    attrs?: AttrInput[],
  ) {
    if (attrs === undefined) return;
    const mirrorKeys = ['fabric', 'color', 'occasion'] as const;
    const present = new Set(
      attrs.map((a) => a.key.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')),
    );
    const data: Partial<
      Record<(typeof mirrorKeys)[number], string | null>
    > = {};

    for (const key of mirrorKeys) {
      if (!present.has(key)) continue;
      const row = attrs.find(
        (a) =>
          a.key.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') === key,
      );
      const raw = row?.values?.[0]?.trim();
      if (!raw) {
        data[key] = null;
        continue;
      }
      const def = await this.prisma.attributeDefinition.findUnique({
        where: { key },
        include: { options: true },
      });
      const opt = def?.options.find(
        (o) => o.value === raw || o.label === raw,
      );
      data[key] = opt?.label ?? raw;
    }

    if (Object.keys(data).length) {
      await this.prisma.product.update({ where: { id: productId }, data });
    }
  }

  private slugValue(label: string) {
    return label
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  /** Merge legacy fabric/color/occasion fields into attribute rows when syncing. */
  private mergeFieldMirrors(
    attrs: AttrInput[] | undefined,
    fields: {
      fabric?: string | null;
      color?: string | null;
      occasion?: string | null;
    },
  ): AttrInput[] | undefined {
    const hasFields =
      !!fields.fabric?.trim() ||
      !!fields.color?.trim() ||
      !!fields.occasion?.trim();
    if (attrs === undefined && !hasFields) return undefined;

    const out: AttrInput[] = [...(attrs || [])];
    const hasKey = (key: string) =>
      out.some(
        (a) =>
          a.key.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') === key,
      );
    const push = (key: string, raw?: string | null) => {
      if (!raw?.trim() || hasKey(key)) return;
      out.push({ key, values: [raw.trim()] });
    };
    push('fabric', fields.fabric);
    push('color', fields.color);
    push('occasion', fields.occasion);
    return out;
  }

  async create(data: {
    slug: string;
    name: string;
    description: string;
    category?: string;
    categories?: string[];
    collection?: string;
    collections?: string[];
    occasion?: string;
    occasions?: string[];
    fabric?: string;
    fabrics?: string[];
    audience?: string;
    audiences?: string[];
    fit?: string;
    fits?: string[];
    color?: string;
    colors?: string[];
    badge?: string;
    badges?: string[];
    care?: string;
    measurementsJson?: unknown;
    lookProductIds?: string[] | null;
    isOriginal?: boolean;
    status?: ProductStatus;
    pricePaise: number;
    compareAtPaise?: number;
    hsnCode?: string;
    gstRateBps?: number;
    shadesJson?: unknown;
    images?: { url: string; alt?: string; sortOrder?: number }[];
    variants?: {
      sku?: string;
      size: string;
      onHand?: number;
      lowStockAt?: number;
    }[];
    attributes?: AttrInput[];
    modelLinks?: ModelLinkInput[];
    badgeIds?: string[];
    metaobjectIds?: string[];
    editionIds?: string[];
  }) {
    if (!data.name?.trim()) throw new BadRequestException('Name is required');
    const tax = taxonomyBundle({ ...data, clearLegacyTaxonomy: true });
    if (!tax.category) {
      throw new BadRequestException('Category is required');
    }
    if (!Number.isFinite(data.pricePaise) || data.pricePaise < 0) {
      throw new BadRequestException('Price is required');
    }
    if (data.status === ProductStatus.PUBLISHED && !data.images?.length) {
      throw new BadRequestException('At least one image required to publish');
    }
    if (!data.variants?.length) {
      throw new BadRequestException('At least one size/variant is required');
    }

    const slug = data.slug.trim();

    const product = await this.prisma.product.create({
      data: {
        slug,
        name: data.name.trim(),
        description: data.description ?? '',
        category: tax.category,
        collection: tax.collection,
        occasion: tax.occasion,
        fabric: tax.fabric,
        color: tax.color,
        audience: tax.audience,
        fit: tax.fit,
        categories: tax.categories,
        collections: tax.collections,
        occasions: tax.occasions,
        colors: tax.colors,
        fabrics: tax.fabrics,
        audiences: tax.audiences,
        fits: tax.fits,
        badge: null,
        badges: [],
        care: data.care?.trim() || null,
        measurementsJson: data.measurementsJson as
          | Prisma.InputJsonValue
          | undefined,
        lookProductIds:
          data.lookProductIds === undefined
            ? undefined
            : data.lookProductIds === null
              ? Prisma.JsonNull
              : (data.lookProductIds as Prisma.InputJsonValue),
        isOriginal: data.isOriginal ?? false,
        status: data.status ?? ProductStatus.DRAFT,
        pricePaise: data.pricePaise,
        compareAtPaise: data.compareAtPaise,
        hsnCode: data.hsnCode?.trim() || null,
        gstRateBps:
          typeof data.gstRateBps === 'number' ? data.gstRateBps : 500,
        shadesJson: data.shadesJson as Prisma.InputJsonValue | undefined,
        images: data.images?.length
          ? {
              create: data.images.map((img, i) => ({
                url: img.url,
                alt: img.alt,
                sortOrder: img.sortOrder ?? i,
              })),
            }
          : undefined,
      },
    });

    for (const v of data.variants) {
      await this.prisma.productVariant.create({
        data: {
          productId: product.id,
          sku: await this.resolveSku(product.id, v.size, v.sku),
          size: v.size,
          onHand: 0,
          lowStockAt: v.lowStockAt ?? 2,
        },
      });
    }

    await this.syncAttributes(product.id, data.attributes ?? []);
    await this.syncModelLinks(product.id, data.modelLinks ?? []);
    await this.syncBadgeLinks(product.id, data.badgeIds ?? []);
    await this.syncMetaobjectLinks(product.id, data.metaobjectIds ?? []);
    await this.syncEditionLinks(product.id, data.editionIds ?? []);
    return this.get(product.id);
  }

  async update(
    id: string,
    data: Partial<{
      slug: string;
      name: string;
      description: string;
      category: string;
      categories: string[];
      collection: string | null;
      collections: string[];
      occasion: string | null;
      occasions: string[];
      fabric: string | null;
      fabrics: string[];
      audience: string | null;
      audiences: string[];
      fit: string | null;
      fits: string[];
      color: string | null;
      colors: string[];
      badge: string | null;
      badges: string[];
      care: string | null;
      measurementsJson: unknown;
      lookProductIds: string[] | null;
      isOriginal: boolean;
      status: ProductStatus;
      pricePaise: number;
      compareAtPaise: number | null;
      hsnCode?: string | null;
      gstRateBps?: number;
      shadesJson: unknown;
      attributes: AttrInput[];
      modelLinks: ModelLinkInput[];
      badgeIds: string[];
      metaobjectIds?: string[];
      editionIds?: string[];
    }>,
  ) {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { images: true },
    });
    if (!existing) throw new NotFoundException('Product not found');

    if (
      data.status === ProductStatus.PUBLISHED &&
      existing.images.length === 0
    ) {
      throw new BadRequestException('At least one image required to publish');
    }

    const {
      measurementsJson,
      lookProductIds,
      shadesJson,
      attributes,
      modelLinks,
      badgeIds,
      metaobjectIds,
      editionIds,
      badge: _badge,
      badges: _badges,
      categories,
      collections,
      occasions,
      colors,
      fabrics,
      audiences,
      fits,
      category,
      collection,
      occasion,
      color,
      fabric,
      audience,
      fit,
      ...rest
    } = data;

    const taxTouched =
      categories !== undefined ||
      collections !== undefined ||
      occasions !== undefined ||
      colors !== undefined ||
      fabrics !== undefined ||
      audiences !== undefined ||
      fits !== undefined ||
      category !== undefined ||
      collection !== undefined ||
      occasion !== undefined ||
      color !== undefined ||
      fabric !== undefined ||
      audience !== undefined ||
      fit !== undefined;

    const tax = taxTouched
      ? taxonomyBundle({
          category: category ?? existing.category,
          categories: categories ?? existing.categories,
          collection:
            collection === undefined ? existing.collection : collection,
          collections: collections ?? existing.collections,
          occasion: occasion === undefined ? existing.occasion : occasion,
          occasions: occasions ?? existing.occasions,
          color: color === undefined ? existing.color : color,
          colors: colors ?? existing.colors,
          fabric: fabric === undefined ? existing.fabric : fabric,
          fabrics: fabrics ?? existing.fabrics,
          audience: audience === undefined ? existing.audience : audience,
          audiences: audiences ?? existing.audiences,
          fit: fit === undefined ? existing.fit : fit,
          fits: fits ?? existing.fits,
          clearLegacyTaxonomy: true,
        })
      : null;

    if (tax && !tax.category) {
      throw new BadRequestException('Category is required');
    }

    await this.prisma.product.update({
      where: { id },
      data: {
        ...rest,
        ...(tax
          ? {
              category: tax.category,
              collection: tax.collection,
              occasion: tax.occasion,
              fabric: tax.fabric,
              color: tax.color,
              audience: tax.audience,
              fit: tax.fit,
              categories: tax.categories,
              collections: tax.collections,
              occasions: tax.occasions,
              colors: tax.colors,
              fabrics: tax.fabrics,
              audiences: tax.audiences,
              fits: tax.fits,
            }
          : {}),
        badge: null,
        badges: [],
        shadesJson:
          shadesJson === undefined
            ? undefined
            : (shadesJson as Prisma.InputJsonValue),
        measurementsJson:
          measurementsJson === undefined
            ? undefined
            : (measurementsJson as Prisma.InputJsonValue),
        lookProductIds:
          lookProductIds === undefined
            ? undefined
            : lookProductIds === null
              ? Prisma.JsonNull
              : (lookProductIds as Prisma.InputJsonValue),
      },
    });
    if (
      data.status === ProductStatus.PUBLISHED &&
      existing.status !== ProductStatus.PUBLISHED
    ) {
      void this.audit
        .record({
          action: 'catalog.publish',
          entity: 'Product',
          entityId: id,
          meta: { name: existing.name },
        })
        .catch(() => {});
    }
    await this.syncAttributes(id, attributes);
    await this.syncModelLinks(id, modelLinks);
    await this.syncBadgeLinks(id, badgeIds);
    await this.syncMetaobjectLinks(id, metaobjectIds);
    await this.syncEditionLinks(id, editionIds);
    return this.get(id);
  }

  async saveDraft(id: string, body: ProductDraftPayload) {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        metaobjectLinks: { orderBy: { sortOrder: 'asc' } },
        collectionLinks: { orderBy: { sortOrder: 'asc' } },
        modelLinks: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!existing) throw new NotFoundException('Product not found');

    if (
      existing.status === ProductStatus.DRAFT ||
      existing.status === ProductStatus.ARCHIVED
    ) {
      await this.update(id, {
        name: body.name,
        slug: body.slug,
        description: body.description,
        categories: body.categories,
        care: body.care,
        measurementsJson: body.measurementsJson,
        pricePaise: body.pricePaise,
        compareAtPaise: body.compareAtPaise,
        hsnCode: body.hsnCode,
        gstRateBps: body.gstRateBps,
        isOriginal: body.isOriginal,
        metaobjectIds: body.metaobjectIds,
        editionIds: body.editionIds,
        modelLinks: body.modelLinks,
        lookProductIds: body.lookProductIds,
      });
      const imageUrls = this.normalizeDraftImageUrls(body.imageUrls);
      if (imageUrls) {
        await this.setImages(id, imageUrls);
      }
      await this.prisma.product.update({
        where: { id },
        data: { draftJson: Prisma.DbNull },
      });
      return this.get(id);
    }

    // PUBLISHED: content edits go to draftJson only (live columns untouched).
    const draftJson = this.buildDraftSnapshot(existing, body);
    await this.prisma.product.update({
      where: { id },
      data: { draftJson },
    });
    return this.get(id);
  }

  async publishDraft(id: string) {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        metaobjectLinks: { orderBy: { sortOrder: 'asc' } },
        collectionLinks: { orderBy: { sortOrder: 'asc' } },
        modelLinks: { orderBy: { sortOrder: 'asc' } },
      },
    });
    if (!existing) throw new NotFoundException('Product not found');

    const draft = (existing.draftJson || null) as ProductDraftPayload | null;

    if (draft) {
      const imageUrls = this.normalizeDraftImageUrls(draft.imageUrls);
      // Apply draft content first without publish gate; images may still be draft-only.
      await this.update(id, {
        name: draft.name,
        slug: draft.slug,
        description: draft.description,
        categories: draft.categories,
        care: draft.care,
        measurementsJson: draft.measurementsJson,
        pricePaise: draft.pricePaise,
        compareAtPaise: draft.compareAtPaise,
        hsnCode: draft.hsnCode,
        gstRateBps: draft.gstRateBps,
        isOriginal: draft.isOriginal,
        metaobjectIds: draft.metaobjectIds,
        editionIds: draft.editionIds,
        modelLinks: draft.modelLinks,
        lookProductIds: draft.lookProductIds,
      });
      if (imageUrls !== undefined) {
        await this.setImages(id, imageUrls);
      }
      const live = await this.prisma.product.findUnique({
        where: { id },
        include: { images: true },
      });
      if (!live?.images.length) {
        throw new BadRequestException(
          'At least one image required to publish',
        );
      }
      await this.prisma.product.update({
        where: { id },
        data: {
          status: ProductStatus.PUBLISHED,
          draftJson: Prisma.DbNull,
        },
      });
      if (existing.status !== ProductStatus.PUBLISHED) {
        void this.audit
          .record({
            action: 'catalog.publish',
            entity: 'Product',
            entityId: id,
            meta: { name: draft.name || existing.name },
          })
          .catch(() => {});
      }
      return this.get(id);
    }

    if (existing.status === ProductStatus.DRAFT) {
      if (existing.images.length === 0) {
        throw new BadRequestException(
          'At least one image required to publish',
        );
      }
      await this.prisma.product.update({
        where: { id },
        data: { status: ProductStatus.PUBLISHED, draftJson: Prisma.DbNull },
      });
      void this.audit
        .record({
          action: 'catalog.publish',
          entity: 'Product',
          entityId: id,
          meta: { name: existing.name },
        })
        .catch(() => {});
      return this.get(id);
    }

    // Already published with no pending draft — no-op refresh.
    await this.prisma.product.update({
      where: { id },
      data: { draftJson: Prisma.DbNull },
    });
    return this.get(id);
  }

  async resetDraft(id: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Product not found');
    await this.prisma.product.update({
      where: { id },
      data: { draftJson: Prisma.DbNull },
    });
    return this.get(id);
  }

  async upsertVariant(
    productId: string,
    data: {
      id?: string;
      sku?: string;
      size: string;
      onHand?: number;
      lowStockAt?: number;
    },
  ) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product) throw new NotFoundException('Product not found');

    const sku = await this.resolveSku(
      productId,
      data.size,
      data.sku,
      data.id,
    );

    if (data.id) {
      // Catalog must not overwrite inventory-owned onHand (StockLevel is source of truth).
      return this.prisma.productVariant.update({
        where: { id: data.id },
        data: {
          sku,
          size: data.size,
          ...(data.lowStockAt !== undefined
            ? { lowStockAt: data.lowStockAt }
            : {}),
        },
      });
    }
    return this.prisma.productVariant.create({
      data: {
        productId,
        sku,
        size: data.size,
        onHand: 0,
        lowStockAt: data.lowStockAt ?? 2,
      },
    });
  }

  async setImages(
    productId: string,
    images: { url: string; alt?: string; sortOrder?: number }[],
  ) {
    const product = await this.get(productId);
    if (!images.length) {
      if (product.status === ProductStatus.PUBLISHED) {
        throw new BadRequestException(
          'At least one image required while product is published',
        );
      }
      await this.prisma.productImage.deleteMany({ where: { productId } });
      return this.get(productId);
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.productImage.deleteMany({ where: { productId } });
      await tx.productImage.createMany({
        data: images.map((img, i) => ({
          productId,
          url: img.url,
          alt: img.alt,
          sortOrder: img.sortOrder ?? i,
        })),
      });
    });
    return this.get(productId);
  }

  async deleteVariant(productId: string, variantId: string) {
    const variant = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
    });
    if (!variant) throw new NotFoundException('Variant not found');

    const siblings = await this.prisma.productVariant.count({
      where: { productId },
    });
    if (siblings <= 1) {
      throw new BadRequestException('Product must keep at least one size');
    }

    const usedOnOrders = await this.prisma.orderItem.count({
      where: { variantId },
    });
    if (usedOnOrders > 0) {
      throw new BadRequestException(
        'Cannot delete a size that appears on past orders — archive the product or leave the size',
      );
    }

    await this.prisma.productVariant.delete({ where: { id: variantId } });
    return { ok: true as const, id: variantId };
  }

  async archive(id: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Product not found');
    await this.prisma.product.update({
      where: { id },
      data: { status: ProductStatus.ARCHIVED },
    });
    return { ok: true as const, id };
  }

  /**
   * Permanently remove a product. Blocked when any order line references
   * this product or its variants — archive instead to keep order history intact.
   */
  async hardDelete(id: string) {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      select: { id: true, name: true, variants: { select: { id: true } } },
    });
    if (!existing) throw new NotFoundException('Product not found');

    const variantIds = existing.variants.map((v) => v.id);
    const orderLineCount = await this.prisma.orderItem.count({
      where: {
        OR: [
          { productId: id },
          ...(variantIds.length ? [{ variantId: { in: variantIds } }] : []),
        ],
      },
    });
    if (orderLineCount > 0) {
      throw new ConflictException(
        `Cannot permanently delete “${existing.name}” — ${orderLineCount} order line(s) reference it. Archive the product instead so past orders stay intact.`,
      );
    }

    await this.prisma.product.delete({ where: { id } });
    void this.audit
      .record({
        action: 'catalog.product_hard_delete',
        entity: 'Product',
        entityId: id,
        meta: { name: existing.name },
      })
      .catch(() => {});
    return { ok: true as const, id, deleted: true as const };
  }

  async bulkSetStatus(ids: string[], status: ProductStatus) {
    if (!ids.length) throw new BadRequestException('No product ids');
    if (status === ProductStatus.PUBLISHED) {
      const withoutImages = await this.prisma.product.findMany({
        where: { id: { in: ids }, images: { none: {} } },
        select: { id: true, name: true },
      });
      if (withoutImages.length) {
        throw new BadRequestException(
          `Cannot publish without images: ${withoutImages.map((p) => p.name).join(', ')}`,
        );
      }
    }
    const result = await this.prisma.product.updateMany({
      where: { id: { in: ids } },
      data: { status },
    });
    if (status === ProductStatus.PUBLISHED) {
      void this.audit
        .record({
          action: 'catalog.bulk_publish',
          entity: 'Product',
          meta: { ids, count: result.count },
        })
        .catch(() => {});
    }
    return { updated: result.count };
  }

  private async ensureMasterSeeded() {
    if (this.masterSeeded) return;
    await this.ensureDefaultOptions();
    await this.ensureDefaultAttributeDefs();
    await this.ensureDefaultMeasurementFields();
    await this.ensureDefaultSizeCharts();
    this.masterSeeded = true;
  }

  async ensureDefaultOptions() {
    const defaults: {
      type: CatalogOptionType;
      label: string;
      hex?: string;
      sortOrder: number;
    }[] = [
      { type: CatalogOptionType.CATEGORY, label: 'Kurta Sets', sortOrder: 0 },
      { type: CatalogOptionType.CATEGORY, label: 'Sarees', sortOrder: 1 },
      { type: CatalogOptionType.CATEGORY, label: 'Dresses', sortOrder: 2 },
      { type: CatalogOptionType.CATEGORY, label: 'Tops', sortOrder: 3 },
      { type: CatalogOptionType.CATEGORY, label: 'Bottoms', sortOrder: 4 },
      { type: CatalogOptionType.CATEGORY, label: 'Accessories', sortOrder: 5 },
      { type: CatalogOptionType.FABRIC, label: 'Handloom Linen', sortOrder: 0 },
      { type: CatalogOptionType.FABRIC, label: 'Khadi Cotton', sortOrder: 1 },
      { type: CatalogOptionType.FABRIC, label: 'Silk', sortOrder: 2 },
      { type: CatalogOptionType.FIT, label: 'Regular', sortOrder: 0 },
      { type: CatalogOptionType.FIT, label: 'Relaxed', sortOrder: 1 },
      { type: CatalogOptionType.FIT, label: 'Slim', sortOrder: 2 },
      { type: CatalogOptionType.AUDIENCE, label: 'Unisex', sortOrder: 0 },
      { type: CatalogOptionType.AUDIENCE, label: 'Female', sortOrder: 1 },
      { type: CatalogOptionType.SIZE, label: 'Free Size', sortOrder: 0 },
      { type: CatalogOptionType.SIZE, label: 'One Size', sortOrder: 1 },
      { type: CatalogOptionType.SIZE, label: 'XXS', sortOrder: 2 },
      { type: CatalogOptionType.SIZE, label: 'XS', sortOrder: 3 },
      { type: CatalogOptionType.SIZE, label: 'S', sortOrder: 4 },
      { type: CatalogOptionType.SIZE, label: 'M', sortOrder: 5 },
      { type: CatalogOptionType.SIZE, label: 'L', sortOrder: 6 },
      { type: CatalogOptionType.SIZE, label: 'XL', sortOrder: 7 },
      { type: CatalogOptionType.SIZE, label: 'XXL', sortOrder: 8 },
      { type: CatalogOptionType.SIZE, label: 'XXXL', sortOrder: 9 },
    ];
    for (const d of defaults) {
      await this.prisma.catalogOption.upsert({
        where: { type_label: { type: d.type, label: d.label } },
        create: d,
        update: {},
      });
    }
  }

  async ensureDefaultAttributeDefs() {
    const defs: {
      key: string;
      label: string;
      sortOrder: number;
      multi: boolean;
      uiType: 'TEXT' | 'SELECT' | 'MULTI_SELECT' | 'SWATCH' | 'BOOLEAN';
      group: string;
      primaryFacet?: boolean;
      showOnCard?: boolean;
      filterable?: boolean;
    }[] = [
      {
        key: 'color',
        label: 'Color',
        sortOrder: 0,
        multi: true,
        uiType: 'SWATCH',
        group: 'Look',
        primaryFacet: true,
        showOnCard: false,
      },
      {
        key: 'fabric',
        label: 'Fabric',
        sortOrder: 1,
        multi: true,
        uiType: 'MULTI_SELECT',
        group: 'Craft',
        primaryFacet: true,
        showOnCard: true,
      },
      {
        key: 'occasion',
        label: 'Occasion',
        sortOrder: 2,
        multi: true,
        uiType: 'MULTI_SELECT',
        group: 'Look',
        primaryFacet: false,
      },
      {
        key: 'neck',
        label: 'Neck',
        sortOrder: 3,
        multi: true,
        uiType: 'MULTI_SELECT',
        group: 'Fit',
      },
      {
        key: 'collar',
        label: 'Collar',
        sortOrder: 4,
        multi: true,
        uiType: 'MULTI_SELECT',
        group: 'Fit',
      },
      {
        key: 'fit',
        label: 'Fit',
        sortOrder: 5,
        multi: false,
        uiType: 'SELECT',
        group: 'Fit',
      },
      {
        key: 'sleeve',
        label: 'Sleeve',
        sortOrder: 6,
        multi: true,
        uiType: 'MULTI_SELECT',
        group: 'Fit',
      },
    ];
    for (const d of defs) {
      await this.prisma.attributeDefinition.upsert({
        where: { key: d.key },
        create: {
          key: d.key,
          label: d.label,
          multi: d.multi,
          sortOrder: d.sortOrder,
          uiType: d.uiType,
          group: d.group,
          primaryFacet: d.primaryFacet ?? false,
          showOnCard: d.showOnCard ?? false,
          filterable: d.filterable ?? true,
          facetable: true,
          showOnPdp: true,
        },
        update: {
          uiType: d.uiType,
          group: d.group,
          multi: d.multi,
          ...(d.primaryFacet ? { primaryFacet: true } : {}),
          ...(d.showOnCard ? { showOnCard: true } : {}),
        },
      });
    }

    // Seed options from CatalogOption fabric/color/occasion labels
    const mapType: Record<string, CatalogOptionType> = {
      fabric: CatalogOptionType.FABRIC,
      color: CatalogOptionType.COLOR,
      occasion: CatalogOptionType.OCCASION,
    };
    for (const [key, type] of Object.entries(mapType)) {
      const def = await this.prisma.attributeDefinition.findUnique({
        where: { key },
      });
      if (!def) continue;
      const opts = await this.prisma.catalogOption.findMany({
        where: { type, active: true },
      });
      for (const o of opts) {
        const value = this.slugValue(o.label);
        await this.prisma.attributeOption.upsert({
          where: {
            definitionId_value: { definitionId: def.id, value },
          },
          create: {
            definitionId: def.id,
            label: o.label,
            value,
            hex: o.hex,
            sortOrder: o.sortOrder,
          },
          update: { label: o.label, hex: o.hex ?? undefined },
        });
      }
    }

    // Fit defaults
    const fit = await this.prisma.attributeDefinition.findUnique({
      where: { key: 'fit' },
    });
    if (fit) {
      for (const [i, label] of ['Regular', 'Relaxed', 'Slim', 'Oversized'].entries()) {
        const value = this.slugValue(label);
        await this.prisma.attributeOption.upsert({
          where: { definitionId_value: { definitionId: fit.id, value } },
          create: {
            definitionId: fit.id,
            label,
            value,
            sortOrder: i,
          },
          update: {},
        });
      }
    }
  }

  /** Backfill ProductAttribute from Product.fabric/color/occasion mirrors */
  async backfillAttributesFromProductFields() {
    await this.ensureDefaultOptions();
    await this.ensureDefaultAttributeDefs();
    const products = await this.prisma.product.findMany({
      select: {
        id: true,
        fabric: true,
        color: true,
        occasion: true,
        attributes: { include: { definition: true } },
      },
    });

    let updated = 0;
    for (const p of products) {
      const existing = new Set(p.attributes.map((a) => a.definition.key));
      const toSync: AttrInput[] = p.attributes.map((a) => ({
        key: a.definition.key,
        values: Array.isArray(a.valuesJson)
          ? (a.valuesJson as string[])
          : [],
      }));

      const pushMirror = (key: string, raw: string | null) => {
        if (!raw?.trim() || existing.has(key)) return;
        toSync.push({ key, values: [raw.trim()] });
        existing.add(key);
      };
      pushMirror('fabric', p.fabric);
      pushMirror('color', p.color);
      pushMirror('occasion', p.occasion);

      if (toSync.length > p.attributes.length) {
        await this.syncAttributes(p.id, toSync);
        updated++;
      } else {
        // Ensure ProductAttributeValue rows exist
        for (const a of p.attributes) {
          const values = Array.isArray(a.valuesJson)
            ? (a.valuesJson as string[])
            : [];
          const count = await this.prisma.productAttributeValue.count({
            where: { attributeId: a.id },
          });
          if (count === 0 && values.length) {
            await this.prisma.productAttributeValue.createMany({
              data: values.map((value) => ({
                productId: p.id,
                attributeId: a.id,
                definitionId: a.definitionId,
                value,
              })),
            });
            updated++;
          }
        }
      }
    }
    return { updated };
  }

  async listAttributeDefs(includeInactive = false) {
    await this.ensureMasterSeeded();
    return this.prisma.attributeDefinition.findMany({
      where: includeInactive ? undefined : { active: true },
      include: {
        options: {
          where: includeInactive ? undefined : { active: true },
          orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
  }

  async createAttributeDef(data: {
    key?: string;
    label: string;
    multi?: boolean;
    uiType?: 'TEXT' | 'SELECT' | 'MULTI_SELECT' | 'SWATCH' | 'BOOLEAN';
    group?: string;
    filterable?: boolean;
    facetable?: boolean;
    showOnPdp?: boolean;
    showOnCard?: boolean;
    primaryFacet?: boolean;
  }) {
    const label = data.label.trim();
    if (!label) throw new BadRequestException('Label required');
    const key =
      data.key?.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') ||
      label.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const uiType = data.uiType ?? 'MULTI_SELECT';
    const multi =
      data.multi ??
      (uiType === 'MULTI_SELECT' || uiType === 'SWATCH' || uiType === 'TEXT');
    return this.prisma.attributeDefinition.upsert({
      where: { key },
      create: {
        key,
        label,
        multi,
        uiType,
        group: data.group?.trim() || null,
        filterable: data.filterable ?? true,
        facetable: data.facetable ?? true,
        showOnPdp: data.showOnPdp ?? true,
        showOnCard: data.showOnCard ?? false,
        primaryFacet: data.primaryFacet ?? false,
      },
      update: {
        active: true,
        label,
        ...(data.multi !== undefined ? { multi: data.multi } : {}),
        ...(data.uiType ? { uiType: data.uiType } : {}),
        ...(data.group !== undefined
          ? { group: data.group?.trim() || null }
          : {}),
      },
      include: { options: true },
    });
  }

  async updateAttributeDef(
    id: string,
    data: Partial<{
      label: string;
      multi: boolean;
      active: boolean;
      sortOrder: number;
      uiType: 'TEXT' | 'SELECT' | 'MULTI_SELECT' | 'SWATCH' | 'BOOLEAN';
      group: string | null;
      filterable: boolean;
      facetable: boolean;
      showOnPdp: boolean;
      showOnCard: boolean;
      primaryFacet: boolean;
    }>,
  ) {
    return this.prisma.attributeDefinition.update({
      where: { id },
      data: {
        label: data.label,
        multi: data.multi,
        active: data.active,
        sortOrder: data.sortOrder,
        uiType: data.uiType,
        group: data.group === undefined ? undefined : data.group,
        filterable: data.filterable,
        facetable: data.facetable,
        showOnPdp: data.showOnPdp,
        showOnCard: data.showOnCard,
        primaryFacet: data.primaryFacet,
      },
      include: {
        options: { orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }] },
      },
    });
  }

  async listAttributeOptions(definitionId: string, includeInactive = false) {
    return this.prisma.attributeOption.findMany({
      where: {
        definitionId,
        ...(includeInactive ? {} : { active: true }),
      },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
  }

  async createAttributeOption(data: {
    definitionId: string;
    label: string;
    value?: string;
    hex?: string;
    sortOrder?: number;
  }) {
    const label = data.label.trim();
    if (!label) throw new BadRequestException('Label required');
    const value = data.value?.trim() || this.slugValue(label);
    if (data.hex) {
      const hex = data.hex.trim();
      if (!/^#([0-9A-Fa-f]{6})$/.test(hex)) {
        throw new BadRequestException('Color hex must be #RRGGBB');
      }
    }
    return this.prisma.attributeOption.upsert({
      where: {
        definitionId_value: {
          definitionId: data.definitionId,
          value,
        },
      },
      create: {
        definitionId: data.definitionId,
        label,
        value,
        hex: data.hex?.trim() || null,
        sortOrder: data.sortOrder ?? 0,
        active: true,
      },
      update: {
        active: true,
        label,
        hex: data.hex?.trim() || undefined,
      },
    });
  }

  async updateAttributeOption(
    id: string,
    data: Partial<{
      label: string;
      hex: string | null;
      active: boolean;
      sortOrder: number;
    }>,
  ) {
    return this.prisma.attributeOption.update({ where: { id }, data });
  }

  async listOptions(type?: CatalogOptionType, includeInactive = false) {
    await this.ensureMasterSeeded();
    return this.prisma.catalogOption.findMany({
      where: {
        ...(includeInactive ? {} : { active: true }),
        ...(type ? { type } : {}),
      },
      orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }, { label: 'asc' }],
    });
  }

  async createOption(data: {
    type: CatalogOptionType;
    label: string;
    hex?: string;
  }) {
    const label = data.label.trim();
    if (!label) throw new BadRequestException('Label required');
    if (data.type === CatalogOptionType.COLOR && data.hex) {
      const hex = data.hex.trim();
      if (!/^#([0-9A-Fa-f]{6})$/.test(hex)) {
        throw new BadRequestException('Color hex must be #RRGGBB');
      }
    }
    const max = await this.prisma.catalogOption.aggregate({
      where: { type: data.type },
      _max: { sortOrder: true },
    });
    const nextOrder = (max._max.sortOrder ?? -1) + 1;
    return this.prisma.catalogOption.upsert({
      where: { type_label: { type: data.type, label } },
      create: {
        type: data.type,
        label,
        hex: data.hex?.trim() || null,
        active: true,
        sortOrder: nextOrder,
      },
      update: {
        active: true,
        hex: data.hex?.trim() || undefined,
      },
    });
  }

  async updateOption(
    id: string,
    data: Partial<{
      label: string;
      hex: string | null;
      active: boolean;
      sortOrder: number;
    }>,
  ) {
    return this.prisma.catalogOption.update({ where: { id }, data });
  }

  async ensureDefaultMeasurementFields() {
    const fields = [
      { key: 'bust', label: 'Bust', sortOrder: 0 },
      { key: 'waist', label: 'Waist', sortOrder: 1 },
      { key: 'hip', label: 'Hip', sortOrder: 2 },
      { key: 'length', label: 'Length', sortOrder: 3 },
      { key: 'shoulder', label: 'Shoulder', sortOrder: 4 },
      { key: 'sleeve', label: 'Sleeve', sortOrder: 5 },
    ];
    for (const f of fields) {
      await this.prisma.measurementFieldDef.upsert({
        where: { key: f.key },
        create: f,
        update: {},
      });
    }
  }

  async listMeasurementFields(includeInactive = false) {
    await this.ensureMasterSeeded();
    return this.prisma.measurementFieldDef.findMany({
      where: includeInactive ? undefined : { active: true },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
  }

  async createMeasurementField(data: { key?: string; label: string }) {
    const label = data.label.trim();
    if (!label) throw new BadRequestException('Label required');
    const key =
      data.key?.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') ||
      label.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    return this.prisma.measurementFieldDef.upsert({
      where: { key },
      create: { key, label },
      update: { active: true, label },
    });
  }

  async updateMeasurementField(
    id: string,
    data: Partial<{ label: string; active: boolean; sortOrder: number }>,
  ) {
    return this.prisma.measurementFieldDef.update({ where: { id }, data });
  }

  async ensureDefaultSizeCharts() {
    const count = await this.prisma.sizeChartPreset.count();
    if (count > 0) return;
    await this.prisma.sizeChartPreset.create({
      data: {
        name: 'Default size chart',
        unit: 'cm',
        valuesJson: {},
      },
    });
  }

  async listSizeCharts(includeInactive = false) {
    await this.ensureMasterSeeded();
    return this.prisma.sizeChartPreset.findMany({
      where: includeInactive ? undefined : { active: true },
      orderBy: { name: 'asc' },
    });
  }

  async createSizeChart(data: {
    name: string;
    unit: string;
    valuesJson: unknown;
  }) {
    const name = data.name.trim();
    if (!name) throw new BadRequestException('Name required');
    const unit = data.unit === 'in' ? 'in' : 'cm';
    return this.prisma.sizeChartPreset.create({
      data: {
        name,
        unit,
        valuesJson: data.valuesJson as Prisma.InputJsonValue,
      },
    });
  }

  async updateSizeChart(
    id: string,
    data: Partial<{
      name: string;
      unit: string;
      valuesJson: unknown;
      active: boolean;
    }>,
  ) {
    return this.prisma.sizeChartPreset.update({
      where: { id },
      data: {
        name: data.name,
        unit: data.unit === undefined ? undefined : data.unit === 'in' ? 'in' : 'cm',
        active: data.active,
        valuesJson:
          data.valuesJson === undefined
            ? undefined
            : (data.valuesJson as Prisma.InputJsonValue),
      },
    });
  }

  async listReviews(params?: {
    q?: string;
    hidden?: boolean;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params?.pageSize ?? 30));
    const where: Prisma.ProductReviewWhereInput = {};
    if (typeof params?.hidden === 'boolean') where.hidden = params.hidden;
    if (params?.q?.trim()) {
      const q = params.q.trim();
      where.OR = [
        { authorName: { contains: q, mode: 'insensitive' } },
        { body: { contains: q, mode: 'insensitive' } },
        { title: { contains: q, mode: 'insensitive' } },
        { product: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }
    const [total, items] = await this.prisma.$transaction([
      this.prisma.productReview.count({ where }),
      this.prisma.productReview.findMany({
        where,
        include: {
          product: {
            select: {
              id: true,
              name: true,
              slug: true,
              images: {
                orderBy: { sortOrder: 'asc' },
                take: 1,
                select: { url: true, alt: true },
              },
            },
          },
          images: { orderBy: { sortOrder: 'asc' }, take: 3 },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async setReviewHidden(id: string, hidden: boolean) {
    const review = await this.prisma.productReview.findUnique({
      where: { id },
    });
    if (!review) throw new NotFoundException('Review not found');
    await this.prisma.productReview.update({
      where: { id },
      data: { hidden },
    });
    await this.recomputeProductRating(review.productId);
    return this.prisma.productReview.findUnique({
      where: { id },
      include: {
        product: { select: { id: true, name: true, slug: true } },
      },
    });
  }

  private async recomputeProductRating(productId: string) {
    const agg = await this.prisma.productReview.aggregate({
      where: { productId, hidden: false },
      _avg: { rating: true },
      _count: { _all: true },
    });
    await this.prisma.product.update({
      where: { id: productId },
      data: {
        rating: agg._avg.rating ?? 0,
        reviewCount: agg._count._all,
      },
    });
  }
}
