import { Injectable, NotFoundException } from '@nestjs/common';
import {
  AttributeUiType,
  CatalogOptionType,
  OrderStatus,
  Prisma,
  ProductStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PromotionsService } from '../promotions/promotions.service';

export type CatalogProductDto = {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  images: string[];
  category: string;
  collection?: string;
  occasion?: string;
  sizes: { value: string; label: string }[];
  stock: Record<string, number>;
  badges?: string[];
  /** @deprecated prefer badges + isOriginal */
  badge?: string;
  rating: number;
  reviewCount: number;
  fabric: string;
  color: string;
  colorHex?: string;
  shades: { name: string; hex: string }[];
  care?: string;
  measurements?: {
    unit?: string;
    kind?: string;
    fitNote?: string;
    bySize?: Record<string, Record<string, string>>;
  };
  attributes: {
    key: string;
    label: string;
    values: string[];
    group?: string | null;
    showOnPdp?: boolean;
    showOnCard?: boolean;
    uiType?: AttributeUiType;
  }[];
  isOriginal: boolean;
};

export type AttributeFacetOption = {
  value: string;
  label: string;
  hex?: string | null;
  count: number;
};

export type AttributeFacet = {
  key: string;
  label: string;
  uiType: AttributeUiType;
  primary: boolean;
  group?: string | null;
  options: AttributeFacetOption[];
};

export type CatalogFacets = {
  categories: string[];
  collections: string[];
  occasions: string[];
  colors: string[];
  fabrics: string[];
  sizes: string[];
  price: { min: number; max: number };
  attributes: AttributeFacet[];
};

export type CatalogListParams = {
  category?: string;
  collection?: string;
  occasion?: string;
  badge?: string;
  q?: string;
  size?: string;
  color?: string;
  fabric?: string;
  /** Dynamic attribute filters: key → one or more option values (or labels) */
  attrs?: Record<string, string[]>;
  priceMin?: number;
  priceMax?: number;
  isOriginal?: boolean;
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'name' | 'featured';
  page?: number;
  pageSize?: number;
};

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly promotions: PromotionsService,
  ) {}

  private bestsellerCache: { at: number; ids: string[] } | null = null;

  /** Top sellers by paid order units (90d), cached briefly. */
  private async bestsellerProductIds(limit = 12): Promise<string[]> {
    const now = Date.now();
    if (this.bestsellerCache && now - this.bestsellerCache.at < 60_000) {
      return this.bestsellerCache.ids;
    }
    const since = new Date();
    since.setDate(since.getDate() - 90);
    const items = await this.prisma.orderItem.groupBy({
      by: ['productId'],
      where: {
        productId: { not: null },
        order: {
          status: {
            in: [
              OrderStatus.PAID,
              OrderStatus.CONFIRMED,
              OrderStatus.PACKED,
              OrderStatus.SHIPPED,
              OrderStatus.DELIVERED,
            ],
          },
          createdAt: { gte: since },
        },
      },
      _sum: { quantity: true },
      orderBy: { _sum: { quantity: 'desc' } },
      take: limit,
    });
    const ids = items
      .map((i) => i.productId)
      .filter((id): id is string => !!id);
    this.bestsellerCache = { at: now, ids };
    return ids;
  }

  private async computeRibbons(product: {
    id: string;
    status?: string;
    createdAt?: Date;
    category: string;
    collection?: string | null;
    occasion?: string | null;
    categories?: string[];
    collections?: string[];
    occasions?: string[];
  }): Promise<string[]> {
    const out: string[] = [];
    const isPublished =
      !product.status || product.status === 'PUBLISHED';
    const created = product.createdAt ? new Date(product.createdAt) : null;
    if (isPublished && created) {
      const ageMs = Date.now() - created.getTime();
      if (ageMs <= 30 * 24 * 60 * 60 * 1000) out.push('NEW');
    }
    const top = await this.bestsellerProductIds();
    if (top.includes(product.id)) out.push('BESTSELLER');
    const pct = await this.promotions.salePercentForProduct({
      category: product.category,
      collection: product.collection,
      occasion: product.occasion,
      categories: product.categories,
      collections: product.collections,
      occasions: product.occasions,
    });
    if (pct > 0) out.push('SALE');
    return out;
  }

  private async colorHexMap() {
    const colors = await this.prisma.catalogOption.findMany({
      where: { type: CatalogOptionType.COLOR, active: true },
    });
    const map = new Map<string, string>();
    for (const c of colors) {
      if (c.hex) map.set(c.label.toLowerCase(), c.hex);
    }
    const attrColors = await this.prisma.attributeOption.findMany({
      where: {
        active: true,
        hex: { not: null },
        definition: { key: 'color' },
      },
    });
    for (const o of attrColors) {
      if (o.hex) {
        map.set(o.label.toLowerCase(), o.hex);
        map.set(o.value.toLowerCase(), o.hex);
      }
    }
    return map;
  }

  private normalizeAttrs(
    params?: CatalogListParams,
  ): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    const add = (key: string, values: string[]) => {
      const k = key.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      if (!k) return;
      const cleaned = [
        ...new Set(values.map((v) => v.trim()).filter(Boolean)),
      ];
      if (!cleaned.length) return;
      out[k] = [...new Set([...(out[k] || []), ...cleaned])];
    };
    if (params?.attrs) {
      for (const [k, vals] of Object.entries(params.attrs)) {
        add(k, vals);
      }
    }
    // Legacy query aliases → attribute filters
    if (params?.color?.trim()) add('color', [params.color.trim()]);
    if (params?.fabric?.trim()) add('fabric', [params.fabric.trim()]);
    return out;
  }

  /** Expand labels ↔ option values so URL/PDP labels still match stored slugs. */
  private async expandAttrFilters(
    attrs: Record<string, string[]>,
  ): Promise<Record<string, string[]>> {
    const keys = Object.keys(attrs);
    if (!keys.length) return attrs;
    const defs = await this.prisma.attributeDefinition.findMany({
      where: { key: { in: keys } },
      include: { options: true },
    });
    const out: Record<string, string[]> = {};
    for (const [key, values] of Object.entries(attrs)) {
      const def = defs.find((d) => d.key === key);
      const expanded = new Set(values);
      if (def) {
        for (const v of values) {
          const lower = v.toLowerCase();
          for (const o of def.options) {
            if (
              o.value.toLowerCase() === lower ||
              o.label.toLowerCase() === lower
            ) {
              expanded.add(o.value);
              expanded.add(o.label);
            }
          }
        }
      }
      out[key] = [...expanded];
    }
    return out;
  }

  private buildAttrAnd(
    attrs: Record<string, string[]>,
  ): Prisma.ProductWhereInput[] {
    return Object.entries(attrs).map(([key, values]) => ({
      attributes: {
        some: {
          definition: { key },
          values: {
            some: {
              OR: values.map((v) => ({
                value: { equals: v, mode: 'insensitive' as const },
              })),
            },
          },
        },
      },
    }));
  }

  private buildTextSearch(q: string): Prisma.ProductWhereInput {
    const tokens = q.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return {};

    const fieldOr = (token: string): Prisma.ProductWhereInput[] => [
      { name: { contains: token, mode: 'insensitive' } },
      { description: { contains: token, mode: 'insensitive' } },
      { category: { contains: token, mode: 'insensitive' } },
      { collection: { contains: token, mode: 'insensitive' } },
      { occasion: { contains: token, mode: 'insensitive' } },
      { fabric: { contains: token, mode: 'insensitive' } },
      { color: { contains: token, mode: 'insensitive' } },
      { slug: { contains: token, mode: 'insensitive' } },
      { care: { contains: token, mode: 'insensitive' } },
      { badge: { contains: token, mode: 'insensitive' } },
      {
        variants: {
          some: { sku: { contains: token, mode: 'insensitive' } },
        },
      },
      {
        attributes: {
          some: {
            values: {
              some: { value: { contains: token, mode: 'insensitive' } },
            },
          },
        },
      },
    ];

    if (tokens.length === 1) {
      return { OR: fieldOr(tokens[0]) };
    }

    return {
      AND: tokens.map((token) => ({ OR: fieldOr(token) })),
    };
  }

  private async buildBaseWhere(
    params?: CatalogListParams,
    opts?: { includeFacetFilters?: boolean },
  ): Promise<Prisma.ProductWhereInput> {
    const includeFacet = opts?.includeFacetFilters !== false;
    const where: Prisma.ProductWhereInput = { status: ProductStatus.PUBLISHED };
    if (params?.category?.trim()) {
      const c = params.category.trim();
      where.AND = [
        ...((where.AND as Prisma.ProductWhereInput[]) || []),
        { OR: [{ category: c }, { categories: { has: c } }] },
      ];
    }
    if (params?.collection?.trim()) {
      const c = params.collection.trim();
      where.AND = [
        ...((where.AND as Prisma.ProductWhereInput[]) || []),
        { OR: [{ collection: c }, { collections: { has: c } }] },
      ];
    }
    if (params?.occasion?.trim()) {
      const c = params.occasion.trim();
      where.AND = [
        ...((where.AND as Prisma.ProductWhereInput[]) || []),
        { OR: [{ occasion: c }, { occasions: { has: c } }] },
      ];
    }
    if (params?.badge?.trim()) {
      const badge = params.badge.trim().toUpperCase();
      if (badge === 'NEW') {
        const since = new Date();
        since.setDate(since.getDate() - 30);
        where.createdAt = { gte: since };
      } else if (badge === 'BESTSELLER') {
        const topIds = await this.bestsellerProductIds();
        where.id = { in: topIds.length ? topIds : ['__none__'] };
      } else if (badge === 'SALE') {
        // Matched in memory after load would be expensive; keep soft filter via compareAt or sale windows later
      } else {
        where.badges = { has: badge };
      }
    }
    if (params?.isOriginal === true) where.isOriginal = true;
    if (params?.isOriginal === false) where.isOriginal = false;
    if (params?.q?.trim()) {
      const searchWhere = this.buildTextSearch(params.q.trim());
      const existingAnd = Array.isArray(where.AND)
        ? where.AND
        : where.AND
          ? [where.AND]
          : [];
      where.AND = [...existingAnd, searchWhere];
    }

    if (includeFacet) {
      const attrs = await this.expandAttrFilters(this.normalizeAttrs(params));
      const and: Prisma.ProductWhereInput[] = this.buildAttrAnd(attrs);

      if (params?.size?.trim()) {
        and.push({
          variants: {
            some: {
              size: { equals: params.size.trim(), mode: 'insensitive' },
              onHand: { gte: 1 },
            },
          },
        });
      }
      const priceFilter: Prisma.IntFilter = {};
      if (params?.priceMin != null && !Number.isNaN(params.priceMin)) {
        priceFilter.gte = Math.round(params.priceMin * 100);
      }
      if (params?.priceMax != null && !Number.isNaN(params.priceMax)) {
        priceFilter.lte = Math.round(params.priceMax * 100);
      }
      if (Object.keys(priceFilter).length) {
        and.push({ pricePaise: priceFilter });
      }

      if (and.length) {
        where.AND = [...(Array.isArray(where.AND) ? where.AND : []), ...and];
      }
    }

    return where;
  }

  private orderBy(
    sort?: CatalogListParams['sort'],
  ):
    | Prisma.ProductOrderByWithRelationInput
    | Prisma.ProductOrderByWithRelationInput[] {
    if (sort === 'price_asc') return { pricePaise: 'asc' };
    if (sort === 'price_desc') return { pricePaise: 'desc' };
    if (sort === 'name') return { name: 'asc' };
    if (sort === 'featured') {
      return [{ featuredRank: 'desc' }, { createdAt: 'desc' }];
    }
    return { createdAt: 'desc' };
  }

  private async computeFacets(
    where: Prisma.ProductWhereInput,
  ): Promise<CatalogFacets> {
    const [rows, defs] = await Promise.all([
      this.prisma.product.findMany({
        where,
        select: {
          id: true,
          category: true,
          collection: true,
          occasion: true,
          color: true,
          fabric: true,
          pricePaise: true,
          variants: { select: { size: true, onHand: true, reserved: true } },
        },
      }),
      this.prisma.attributeDefinition.findMany({
        where: { active: true, facetable: true, filterable: true },
        include: {
          options: {
            where: { active: true },
            orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
          },
        },
        orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
      }),
    ]);

    const productIds = rows.map((r) => r.id);
    const valueRows =
      productIds.length === 0
        ? []
        : await this.prisma.productAttributeValue.findMany({
            where: { productId: { in: productIds } },
            select: { definitionId: true, value: true, productId: true },
          });

    const categories = new Set<string>();
    const collections = new Set<string>();
    const occasions = new Set<string>();
    const colors = new Set<string>();
    const fabrics = new Set<string>();
    const sizes = new Set<string>();
    let minPaise = Number.POSITIVE_INFINITY;
    let maxPaise = 0;

    for (const r of rows) {
      if (r.category) categories.add(r.category);
      if (r.collection) collections.add(r.collection);
      if (r.occasion) occasions.add(r.occasion);
      if (r.color) colors.add(r.color);
      if (r.fabric) fabrics.add(r.fabric);
      if (r.pricePaise < minPaise) minPaise = r.pricePaise;
      if (r.pricePaise > maxPaise) maxPaise = r.pricePaise;
      for (const v of r.variants) {
        if (v.onHand - v.reserved > 0) sizes.add(v.size);
      }
    }

    const countByDefValue = new Map<string, Set<string>>();
    for (const v of valueRows) {
      const k = `${v.definitionId}::${v.value.toLowerCase()}`;
      if (!countByDefValue.has(k)) countByDefValue.set(k, new Set());
      countByDefValue.get(k)!.add(v.productId);
    }

    const attributes: AttributeFacet[] = defs.map((d) => {
      const optionCounts = new Map<string, { label: string; hex?: string | null; count: number }>();
      for (const o of d.options) {
        const set =
          countByDefValue.get(`${d.id}::${o.value.toLowerCase()}`) ||
          countByDefValue.get(`${d.id}::${o.label.toLowerCase()}`);
        const count = set?.size ?? 0;
        if (count > 0) {
          optionCounts.set(o.value, {
            label: o.label,
            hex: o.hex,
            count,
          });
        }
      }
      // Free-text / values without options
      for (const [k, set] of countByDefValue) {
        if (!k.startsWith(`${d.id}::`)) continue;
        const value = k.slice(d.id.length + 2);
        if (optionCounts.has(value)) continue;
        const matchOpt = d.options.find(
          (o) => o.value.toLowerCase() === value || o.label.toLowerCase() === value,
        );
        if (matchOpt) continue;
        optionCounts.set(value, {
          label: value,
          hex: null,
          count: set.size,
        });
      }

      return {
        key: d.key,
        label: d.label,
        uiType: d.uiType,
        primary: d.primaryFacet,
        group: d.group,
        options: [...optionCounts.entries()]
          .map(([value, meta]) => ({
            value,
            label: meta.label,
            hex: meta.hex,
            count: meta.count,
          }))
          .sort((a, b) => a.label.localeCompare(b.label)),
      };
    }).filter((f) => f.options.length > 0);

    const sortStr = (a: string, b: string) => a.localeCompare(b);
    return {
      categories: [...categories].sort(sortStr),
      collections: [...collections].sort(sortStr),
      occasions: [...occasions].sort(sortStr),
      colors: [...colors].sort(sortStr),
      fabrics: [...fabrics].sort(sortStr),
      sizes: [...sizes].sort(sortStr),
      price: {
        min: Number.isFinite(minPaise) ? Math.round(minPaise / 100) : 0,
        max: maxPaise > 0 ? Math.round(maxPaise / 100) : 0,
      },
      attributes,
    };
  }

  async facetSchema() {
    const defs = await this.prisma.attributeDefinition.findMany({
      where: { active: true, filterable: true },
      include: {
        options: {
          where: { active: true },
          orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });
    return {
      attributes: defs.map((d) => ({
        key: d.key,
        label: d.label,
        uiType: d.uiType,
        primary: d.primaryFacet,
        group: d.group,
        multi: d.multi,
        options: d.options.map((o) => ({
          value: o.value,
          label: o.label,
          hex: o.hex,
        })),
      })),
    };
  }

  /** Storefront slices (merch, carousels) — skips facet aggregation and total count. */
  async listPublishedItems(params?: CatalogListParams): Promise<CatalogProductDto[]> {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(48, Math.max(1, params?.pageSize ?? 24));
    const where = await this.buildBaseWhere(params, {
      includeFacetFilters: true,
    });
    const orderBy = this.orderBy(params?.sort);

    const [products, hexMap] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: {
          images: { orderBy: { sortOrder: 'asc' } },
          variants: { orderBy: { size: 'asc' } },
          attributes: {
            include: {
              definition: {
                include: {
                  options: { where: { active: true } },
                },
              },
            },
            orderBy: { definition: { sortOrder: 'asc' } },
          },
        },
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.colorHexMap(),
    ]);

    return Promise.all(products.map((p) => this.toDtoWithSale(p, hexMap)));
  }

  async listPublished(params?: CatalogListParams): Promise<{
    items: CatalogProductDto[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    facets: CatalogFacets;
  }> {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(48, Math.max(1, params?.pageSize ?? 24));
    const where = await this.buildBaseWhere(params, {
      includeFacetFilters: true,
    });
    const facetWhere = await this.buildBaseWhere(params, {
      includeFacetFilters: false,
    });
    const orderBy = this.orderBy(params?.sort);

    const [products, hexMap, total, facets] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: {
          images: { orderBy: { sortOrder: 'asc' } },
          variants: { orderBy: { size: 'asc' } },
          attributes: {
            include: {
              definition: {
                include: {
                  options: { where: { active: true } },
                },
              },
            },
            orderBy: { definition: { sortOrder: 'asc' } },
          },
        },
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.colorHexMap(),
      this.prisma.product.count({ where }),
      this.computeFacets(facetWhere),
    ]);

    return {
      items: await Promise.all(
        products.map((p) => this.toDtoWithSale(p, hexMap)),
      ),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      facets,
    };
  }

  /** @deprecated use listPublished — kept for internal callers */
  async listPublishedAll(): Promise<CatalogProductDto[]> {
    const res = await this.listPublished({ page: 1, pageSize: 500 });
    return res.items;
  }

  async findPublishedByIds(ids: string[]): Promise<CatalogProductDto[]> {
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) return [];
    const hexMap = await this.colorHexMap();
    const products = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.PUBLISHED,
        OR: [{ id: { in: unique } }, { slug: { in: unique } }],
      },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { orderBy: { size: 'asc' } },
        attributes: {
            include: {
              definition: {
                include: {
                  options: { where: { active: true } },
                },
              },
            },
          orderBy: { definition: { sortOrder: 'asc' } },
        },
      },
    });
    return Promise.all(products.map((p) => this.toDtoWithSale(p, hexMap)));
  }

  async getByIdOrSlug(idOrSlug: string): Promise<CatalogProductDto> {
    const hexMap = await this.colorHexMap();
    const product = await this.prisma.product.findFirst({
      where: {
        status: ProductStatus.PUBLISHED,
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { orderBy: { size: 'asc' } },
        attributes: {
            include: {
              definition: {
                include: {
                  options: { where: { active: true } },
                },
              },
            },
          orderBy: { definition: { sortOrder: 'asc' } },
        },
      },
    });
    if (!product) throw new NotFoundException('Product not found');
    return this.toDtoWithSale(product, hexMap);
  }

  async related(idOrSlug: string, limit = 4): Promise<CatalogProductDto[]> {
    const product = await this.prisma.product.findFirst({
      where: {
        status: ProductStatus.PUBLISHED,
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      select: { id: true, category: true },
    });
    if (!product) return [];
    const hexMap = await this.colorHexMap();
    const related = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.PUBLISHED,
        category: product.category,
        id: { not: product.id },
      },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { orderBy: { size: 'asc' } },
        attributes: {
            include: {
              definition: {
                include: {
                  options: { where: { active: true } },
                },
              },
            },
          orderBy: { definition: { sortOrder: 'asc' } },
        },
      },
      take: limit,
      orderBy: [{ featuredRank: 'desc' }, { createdAt: 'desc' }],
    });
    return Promise.all(related.map((p) => this.toDtoWithSale(p, hexMap)));
  }

  async listReviews(idOrSlug: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        status: ProductStatus.PUBLISHED,
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      select: { id: true, rating: true, reviewCount: true },
    });
    if (!product) throw new NotFoundException('Product not found');

    const reviews = await this.prisma.productReview.findMany({
      where: { productId: product.id, hidden: false },
      include: { images: { orderBy: { sortOrder: 'asc' } } },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });

    const grouped = await this.prisma.productReview.groupBy({
      by: ['rating'],
      where: { productId: product.id, hidden: false },
      _count: { _all: true },
    });

    const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };
    for (const row of grouped) {
      const star = Math.min(5, Math.max(1, Math.round(row.rating))) as
        | 1
        | 2
        | 3
        | 4
        | 5;
      distribution[star] += row._count._all;
    }

    return {
      productId: product.id,
      rating: product.rating,
      reviewCount: product.reviewCount || reviews.length,
      distribution,
      items: reviews.map((r) => ({
        id: r.id,
        authorName: r.authorName,
        rating: r.rating,
        title: r.title,
        body: r.body,
        verified: r.verified,
        createdAt: r.createdAt.toISOString(),
        images: r.images.map((img) => ({
          url: img.url,
          alt: img.alt,
        })),
      })),
    };
  }

  async listOptions(type?: CatalogOptionType) {
    return this.prisma.catalogOption.findMany({
      where: {
        active: true,
        ...(type ? { type } : {}),
      },
      orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }, { label: 'asc' }],
    });
  }

  private async toDtoWithSale(
    product: Parameters<CatalogService['toDto']>[0] & {
      createdAt?: Date;
      categories?: string[];
      collections?: string[];
      occasions?: string[];
      colors?: string[];
    },
    hexMap: Map<string, string>,
  ): Promise<CatalogProductDto> {
    const pricing = await this.promotions.effectiveDisplayPrices({
      pricePaise: product.pricePaise,
      compareAtPaise: product.compareAtPaise,
      category: product.category,
      collection: product.collection,
      occasion: product.occasion,
      categories: product.categories,
      collections: product.collections,
      occasions: product.occasions,
    });
    const dto = this.toDto(product, hexMap, pricing);
    dto.badges = await this.computeRibbons(product);
    return dto;
  }

  private toDto(
    product: {
      id: string;
      slug: string;
      name: string;
      description: string;
      category: string;
      collection: string | null;
      occasion: string | null;
      fabric: string | null;
      color: string | null;
      badge: string | null;
      badges?: string[];
      care: string | null;
      measurementsJson: unknown;
      isOriginal: boolean;
      pricePaise: number;
      compareAtPaise: number | null;
      rating: number;
      reviewCount: number;
      shadesJson: unknown;
      images: { url: string }[];
      variants: {
        size: string;
        onHand: number;
        reserved: number;
      }[];
      attributes?: {
        valuesJson: unknown;
        definition: {
          key: string;
          label: string;
          group: string | null;
          showOnPdp: boolean;
          showOnCard: boolean;
          uiType: AttributeUiType;
          options?: { value: string; label: string }[];
        };
      }[];
    },
    hexMap: Map<string, string>,
    pricing?: {
      price: number;
      compareAtPrice?: number;
      salePercent?: number;
    },
  ): CatalogProductDto {
    const stock: Record<string, number> = {};
    const sizes = product.variants.map((v) => {
      const available = Math.max(0, v.onHand - v.reserved);
      stock[v.size] = available;
      return { value: v.size, label: v.size };
    });

    let shades: { name: string; hex: string }[] = [];
    if (Array.isArray(product.shadesJson)) {
      shades = (product.shadesJson as { name?: string; hex?: string }[])
        .filter((s) => s?.name && s?.hex)
        .map((s) => ({ name: s.name!, hex: s.hex! }));
    }

    let measurements:
      | {
          unit?: string;
          bySize?: Record<string, Record<string, string>>;
        }
      | undefined;
    if (
      product.measurementsJson &&
      typeof product.measurementsJson === 'object'
    ) {
      measurements = product.measurementsJson as {
        unit?: string;
        bySize?: Record<string, Record<string, string>>;
      };
    }

    const color = product.color ?? '';
    const colorHex =
      (color && hexMap.get(color.toLowerCase())) ||
      shades.find((s) => s.name.toLowerCase() === color.toLowerCase())?.hex;

    const attributes =
      product.attributes?.map((a) => {
        const raw = Array.isArray(a.valuesJson)
          ? (a.valuesJson as string[])
          : [];
        const labelByValue = new Map(
          (a.definition.options || []).flatMap((o) => [
            [o.value.toLowerCase(), o.label] as const,
            [o.label.toLowerCase(), o.label] as const,
          ]),
        );
        return {
          key: a.definition.key,
          label: a.definition.label,
          values: raw.map((v) => labelByValue.get(v.toLowerCase()) ?? v),
          group: a.definition.group,
          showOnPdp: a.definition.showOnPdp,
          showOnCard: a.definition.showOnCard,
          uiType: a.definition.uiType,
        };
      }) ?? [];

    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: product.description,
      price: pricing?.price ?? product.pricePaise / 100,
      compareAtPrice:
        pricing?.compareAtPrice ??
        (product.compareAtPaise
          ? product.compareAtPaise / 100
          : undefined),
      images: product.images.map((i) => i.url),
      category: product.category,
      collection: product.collection ?? undefined,
      occasion: product.occasion ?? undefined,
      sizes,
      stock,
      badges: (() => {
        const fromArr = Array.isArray(product.badges) ? product.badges : [];
        if (fromArr.length) return fromArr;
        // Legacy single badge (ignore line fakes)
        const legacy = product.badge?.trim();
        if (!legacy) return [];
        const u = legacy.toUpperCase();
        if (
          u === 'ORIGINAL' ||
          u === 'ORIGINALS' ||
          u === 'SELECT' ||
          u === 'SELECTS'
        ) {
          return [];
        }
        return [u === 'HANDPICKED' ? 'HANDPICKED' : legacy];
      })(),
      /** @deprecated prefer badges + isOriginal */
      badge: (() => {
        const fromArr = Array.isArray(product.badges) ? product.badges : [];
        if (fromArr[0]) return fromArr[0];
        const legacy = product.badge?.trim();
        if (!legacy) return undefined;
        const u = legacy.toUpperCase();
        if (
          u === 'ORIGINAL' ||
          u === 'ORIGINALS' ||
          u === 'SELECT' ||
          u === 'SELECTS'
        ) {
          return undefined;
        }
        return legacy;
      })(),
      rating: product.rating,
      reviewCount: product.reviewCount,
      fabric: product.fabric ?? '',
      color,
      colorHex,
      shades,
      care: product.care ?? undefined,
      measurements,
      attributes,
      isOriginal: product.isOriginal,
    };
  }
}
