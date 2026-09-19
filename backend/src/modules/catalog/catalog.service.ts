import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AttributeUiType,
  CatalogOptionType,
  CollectionStatus,
  OrderStatus,
  Prisma,
  ProductStatus,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { MarketResolutionService } from '../markets/market-resolution.service';
import { PromotionsService } from '../promotions/promotions.service';
import { ConfigService } from '@nestjs/config';
import { assertAllowedMediaUrl } from '../../common/http/allowed-media-url';
import { CUSTOMER_IMAGE_MAX_COUNT } from '../../common/http/customer-upload';

function publicReviewAuthorName(name: string | null | undefined) {
  const n = name?.trim();
  if (!n || n.includes('@')) return 'Customer';
  return n;
}

export type CreateProductReviewInput = {
  rating: number;
  title?: string;
  body: string;
  orderNumber?: string;
  images?: { url: string; alt?: string }[];
};

export type CatalogProductDto = {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  compareAtPrice?: number;
  /** Present when ?market= is resolved — ISO 4217 code for price/compareAtPrice. */
  currencyCode?: string;
  images: string[];
  category: string;
  collection?: string;
  occasion?: string;
  sizes: { value: string; label: string; sku?: string }[];
  stock: Record<string, number>;
  badges?: string[];
  /** Craft badges from BadgeDef links (secondary — not primary merch chips) */
  craftBadges?: { slug: string; label: string; iconUrl: string | null }[];
  /** @deprecated prefer badges + isOriginal */
  badge?: string;
  onOffer?: boolean;
  rating: number;
  reviewCount: number;
  fabric: string;
  color: string;
  colorHex?: string;
  shades: { name: string; hex: string }[];
  care?: string;
  /** Product ids for PDP “Complete the look” */
  lookProductIds?: string[];
  measurements?: {
    unit?: string;
    displayMode?: string;
    kind?: string;
    fitNote?: string;
    /** Size chart preset name when applied from master data */
    presetName?: string;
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
  models?: {
    id: string;
    name: string;
    imageUrl: string | null;
    description?: string | null;
    heightLabel?: string | null;
    heightCm?: number | null;
    wearingSize: string | null;
    fitNote?: string | null;
    badgeLabel?: string | null;
    presentation?: string | null;
    profileJson?: Record<string, unknown> | null;
    customFieldsJson?: { key: string; value: string }[] | unknown;
    useGenericAvatar?: boolean | null;
  }[];
  metaobjects?: {
    id: string;
    handle: string;
    title: string;
    type: string;
    typeLabel: string;
    imageUrl: string | null;
    fields: Record<string, unknown>;
  }[];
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
  offerFilter?: {
    show: boolean;
    activeCount: number;
    offers: { code: string; label: string; appliesTo: string }[];
  };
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
  onOffer?: boolean;
  /** Coupon code from `?offer=<code>` (not `1` / `true`). */
  offerCode?: string;
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'name' | 'featured';
  page?: number;
  pageSize?: number;
  /** Market handle for presentment pricing (e.g. india, us). */
  market?: string;
};

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly promotions: PromotionsService,
    private readonly markets: MarketResolutionService,
    private readonly config: ConfigService,
  ) {}

  private readonly publishedProductInclude = {
    images: { orderBy: { sortOrder: 'asc' as const } },
    variants: { orderBy: { size: 'asc' as const } },
    attributes: {
      include: {
        definition: {
          include: {
            options: { where: { active: true } },
          },
        },
      },
      orderBy: { definition: { sortOrder: 'asc' as const } },
    },
    modelLinks: {
      include: { model: true },
      orderBy: { sortOrder: 'asc' as const },
    },
    badgeLinks: {
      include: { badge: true },
      where: { badge: { active: true } },
      orderBy: { badge: { sortOrder: 'asc' as const } },
    },
    metaobjectLinks: {
      include: {
        metaobject: { include: { definition: true } },
      },
      where: { metaobject: { active: true } },
      orderBy: { sortOrder: 'asc' as const },
    },
  } satisfies Prisma.ProductInclude;

  /** Slim include for PLP / carousels — card fields only. */
  private readonly plpProductInclude = {
    images: { orderBy: { sortOrder: 'asc' as const }, take: 2 },
    variants: {
      orderBy: { size: 'asc' as const },
      select: {
        size: true,
        sku: true,
        onHand: true,
        reserved: true,
      },
    },
    attributes: {
      where: {
        OR: [
          { definition: { showOnCard: true } },
          { definition: { key: { in: ['audience', 'gender'] } } },
        ],
      },
      include: {
        definition: true,
      },
      orderBy: { definition: { sortOrder: 'asc' as const } },
    },
    modelLinks: {
      take: 1,
      orderBy: { sortOrder: 'asc' as const },
      include: {
        model: {
          select: {
            id: true,
            name: true,
            description: true,
            heightCm: true,
            badgeLabel: true,
            imageUrl: true,
          },
        },
      },
    },
    badgeLinks: {
      include: { badge: true },
      where: { badge: { active: true } },
      orderBy: { badge: { sortOrder: 'asc' as const } },
    },
    metaobjectLinks: {
      include: {
        metaobject: { include: { definition: true } },
      },
      where: {
        metaobject: {
          active: true,
          definition: { type: 'audience' },
        },
      },
      orderBy: { sortOrder: 'asc' as const },
    },
  } satisfies Prisma.ProductInclude;

  private bestsellerCache: { at: number; ids: string[] } | null = null;
  private newIdsCache: {
    key: string;
    at: number;
    ids: Set<string>;
  } | null = null;
  private sizeOrderCache: { at: number; map: Map<string, number> } | null =
    null;
  private facetCache = new Map<string, { at: number; facets: CatalogFacets }>();
  private static readonly FACET_CACHE_TTL_MS = 45_000;
  private static readonly FACET_CACHE_MAX = 80;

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

  /**
   * Product ids in the current latest LIVE collection (featured on home, else
   * most recently published LIVE edition).
   */
  private async newCollectionProductIds(): Promise<Set<string>> {
    const now = Date.now();
    const featured = await this.prisma.collection.findFirst({
      where: { status: 'LIVE', featuredOnHome: true },
      orderBy: [{ publishAt: 'desc' }, { createdAt: 'desc' }],
      select: { id: true, updatedAt: true, periodCode: true, title: true },
    });
    const latest =
      featured ??
      (await this.prisma.collection.findFirst({
        where: { status: 'LIVE' },
        orderBy: [{ publishAt: 'desc' }, { createdAt: 'desc' }],
        select: { id: true, updatedAt: true, periodCode: true, title: true },
      }));
    const key = latest
      ? `${latest.id}:${latest.updatedAt.toISOString()}`
      : 'none';
    if (
      this.newIdsCache &&
      this.newIdsCache.key === key &&
      now - this.newIdsCache.at < 60_000
    ) {
      return this.newIdsCache.ids;
    }
    const ids = new Set<string>();
    if (latest) {
      const links = await this.prisma.collectionProduct.findMany({
        where: { collectionId: latest.id },
        select: { productId: true },
      });
      for (const l of links) ids.add(l.productId);
      const tokens = [latest.periodCode, latest.title]
        .map((t) => t?.trim())
        .filter((t): t is string => Boolean(t));
      if (tokens.length) {
        const byTax = await this.prisma.product.findMany({
          where: {
            status: ProductStatus.PUBLISHED,
            OR: tokens.flatMap((t) => [
              { collection: { equals: t, mode: 'insensitive' as const } },
              { collections: { has: t } },
            ]),
          },
          select: { id: true },
        });
        for (const p of byTax) ids.add(p.id);
      }
    }
    this.newIdsCache = { key, at: now, ids };
    return ids;
  }

  /** Only programmatic merch chip: New (latest LIVE collection). */
  private async computeRibbons(
    product: { id: string },
    newIds?: Set<string>,
  ): Promise<string[]> {
    const ids = newIds ?? (await this.newCollectionProductIds());
    if (ids.has(product.id)) return ['New'];
    return [];
  }

  private facetCacheKey(
    params: CatalogListParams | undefined,
    marketId: string | undefined,
  ): string {
    const attrs = params?.attrs
      ? Object.keys(params.attrs)
          .sort()
          .map((k) => [k, [...(params.attrs![k] || [])].sort()])
      : null;
    return JSON.stringify({
      marketId: marketId ?? null,
      category: params?.category ?? null,
      collection: params?.collection ?? null,
      occasion: params?.occasion ?? null,
      badge: params?.badge ?? null,
      q: params?.q ?? null,
      size: params?.size ?? null,
      color: params?.color ?? null,
      fabric: params?.fabric ?? null,
      attrs,
      priceMin: params?.priceMin ?? null,
      priceMax: params?.priceMax ?? null,
      isOriginal: params?.isOriginal ?? null,
      onOffer: params?.onOffer ?? null,
      offerCode: params?.offerCode ?? null,
    });
  }

  private async computeFacetsCached(
    where: Prisma.ProductWhereInput,
    params: CatalogListParams | undefined,
    marketId: string | undefined,
  ): Promise<CatalogFacets> {
    const key = this.facetCacheKey(params, marketId);
    const now = Date.now();
    const hit = this.facetCache.get(key);
    if (hit && now - hit.at < CatalogService.FACET_CACHE_TTL_MS) {
      return hit.facets;
    }
    const facets = await this.computeFacets(where);
    this.facetCache.set(key, { at: now, facets });
    if (this.facetCache.size > CatalogService.FACET_CACHE_MAX) {
      const oldest = [...this.facetCache.entries()].sort(
        (a, b) => a[1].at - b[1].at,
      )[0];
      if (oldest) this.facetCache.delete(oldest[0]);
    }
    return facets;
  }

  private parseLookProductIds(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    return [
      ...new Set(
        raw
          .map((v) => (typeof v === 'string' ? v.trim() : ''))
          .filter(Boolean),
      ),
    ];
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
      OR: [
        {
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
        },
        {
          metaobjectLinks: {
            some: {
              metaobject: {
                active: true,
                OR: values.map((v) => ({
                  title: { equals: v, mode: 'insensitive' as const },
                })),
                definition: {
                  active: true,
                  OR: [{ facetKey: key }, { type: key }],
                },
              },
            },
          },
        },
      ],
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

  private constrainProductIds(
    where: Prisma.ProductWhereInput,
    ids: string[],
  ) {
    const incoming = ids.length ? ids : ['__none__'];
    const existing = where.id;
    if (
      existing &&
      typeof existing === 'object' &&
      'in' in existing &&
      Array.isArray(existing.in)
    ) {
      const set = new Set(existing.in as string[]);
      const next = incoming.filter((id) => set.has(id));
      where.id = { in: next.length ? next : ['__none__'] };
      return;
    }
    where.id = { in: incoming };
  }

  private async buildBaseWhere(
    params?: CatalogListParams,
    opts?: { includeFacetFilters?: boolean; marketId?: string },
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
      const season = await this.prisma.collection.findFirst({
        where: {
          OR: [
            { periodCode: { equals: c, mode: 'insensitive' } },
            { slug: { equals: c, mode: 'insensitive' } },
            { title: { equals: c, mode: 'insensitive' } },
            { navLabel: { equals: c, mode: 'insensitive' } },
          ],
        },
        select: { id: true, periodCode: true, title: true },
      });
      const tokens = new Set<string>([c]);
      if (season?.periodCode) tokens.add(season.periodCode);
      if (season?.title) tokens.add(season.title);
      const or: Prisma.ProductWhereInput[] = [...tokens].flatMap((t) => [
        { collection: { equals: t, mode: 'insensitive' as const } },
        { collections: { has: t } },
      ]);
      if (season) {
        or.push({ collectionLinks: { some: { collectionId: season.id } } });
      }
      where.AND = [
        ...((where.AND as Prisma.ProductWhereInput[]) || []),
        { OR: or },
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
      const badge = params.badge.trim().toUpperCase().replace(/[\s-]+/g, '');
      if (badge === 'NEW') {
        const newIds = await this.newCollectionProductIds();
        where.id = { in: newIds.size ? [...newIds] : ['__none__'] };
      } else if (badge === 'BESTSELLER') {
        const topIds = await this.bestsellerProductIds();
        where.id = { in: topIds.length ? topIds : ['__none__'] };
      } else if (badge === 'SALE') {
        // Sale is promo-driven; soft-match via compare-at later if needed
      } else {
        where.badges = { has: badge };
      }
    }
    if (params?.isOriginal === true) where.isOriginal = true;
    if (params?.isOriginal === false) where.isOriginal = false;
    if (params?.offerCode?.trim()) {
      const resolved = await this.promotions.shopOfferProductIdsForCode(
        params.offerCode.trim(),
        opts?.marketId,
      );
      if (!resolved.ignore && resolved.productIds) {
        this.constrainProductIds(where, resolved.productIds);
      }
    } else if (params?.onOffer) {
      const offerMeta = await this.promotions.shopOfferFilterMeta(opts?.marketId);
      if (offerMeta.showFilter && offerMeta.productIds.length) {
        this.constrainProductIds(where, offerMeta.productIds);
      }
    }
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
    const [rows, defs, metaDefs] = await Promise.all([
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
      this.prisma.metaobjectDefinition.findMany({
        where: { active: true, facetKey: { not: null } },
        select: { id: true, type: true, label: true, facetKey: true },
        orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
      }),
    ]);

    const productIds = rows.map((r) => r.id);
    const [valueRows, seasonLinks, metaLinks] = await Promise.all([
      productIds.length === 0
        ? Promise.resolve([])
        : this.prisma.productAttributeValue.findMany({
            where: { productId: { in: productIds } },
            select: { definitionId: true, value: true, productId: true },
          }),
      productIds.length === 0
        ? Promise.resolve([])
        : this.prisma.collectionProduct.findMany({
            where: {
              productId: { in: productIds },
              collection: {
                status: {
                  in: [CollectionStatus.LIVE, CollectionStatus.ARCHIVED],
                },
              },
            },
            select: {
              productId: true,
              collection: {
                select: { periodCode: true, title: true, slug: true },
              },
            },
          }),
      productIds.length === 0
        ? Promise.resolve([])
        : this.prisma.productMetaobjectLink.findMany({
            where: { productId: { in: productIds } },
            select: {
              productId: true,
              metaobject: {
                select: {
                  title: true,
                  active: true,
                  definitionId: true,
                  definition: {
                    select: {
                      facetKey: true,
                      type: true,
                      label: true,
                      active: true,
                    },
                  },
                },
              },
            },
          }),
    ]);

    const categories = new Set<string>();
    /** Seasonal editions only (period code preferred) — not CatalogOption labels */
    const collections = new Set<string>();
    const occasions = new Set<string>();
    const colors = new Set<string>();
    const fabrics = new Set<string>();
    const sizes = new Set<string>();
    let minPaise = Number.POSITIVE_INFINITY;
    let maxPaise = 0;

    for (const r of rows) {
      if (r.category) categories.add(r.category);
      if (r.occasion) occasions.add(r.occasion);
      if (r.color) colors.add(r.color);
      if (r.fabric) fabrics.add(r.fabric);
      if (r.pricePaise < minPaise) minPaise = r.pricePaise;
      if (r.pricePaise > maxPaise) maxPaise = r.pricePaise;
      for (const v of r.variants) {
        if (v.size) sizes.add(v.size);
      }
    }

    for (const link of seasonLinks) {
      const code =
        link.collection.periodCode?.trim() ||
        link.collection.slug?.trim() ||
        link.collection.title?.trim();
      if (code) collections.add(code);
    }

    const countByDefValue = new Map<string, Set<string>>();
    for (const v of valueRows) {
      const k = `${v.definitionId}::${v.value.toLowerCase()}`;
      if (!countByDefValue.has(k)) countByDefValue.set(k, new Set());
      countByDefValue.get(k)!.add(v.productId);
    }

    // Metaobject links → facet buckets (audience/fit/…) when facetKey is set
    const metaFacetBuckets = new Map<
      string,
      {
        label: string;
        primary: boolean;
        values: Map<string, Set<string>>;
      }
    >();
    for (const link of metaLinks) {
      const mo = link.metaobject;
      if (!mo?.active || !mo.definition?.active) continue;
      const key = (mo.definition.facetKey || '').trim();
      if (!key) continue;
      const title = mo.title?.trim();
      if (!title) continue;
      if (!metaFacetBuckets.has(key)) {
        const defMeta = metaDefs.find(
          (d) => (d.facetKey || '').trim() === key,
        );
        metaFacetBuckets.set(key, {
          label: defMeta?.label || mo.definition.label || key,
          primary: true,
          values: new Map(),
        });
      }
      const bucket = metaFacetBuckets.get(key)!;
      const vk = title.toLowerCase();
      if (!bucket.values.has(vk)) bucket.values.set(vk, new Set());
      bucket.values.get(vk)!.add(link.productId);
      // keep display casing of first title seen
      if (!bucket.values.has(title)) {
        /* Map keyed by lower — store canonical via separate pass */
      }
    }

    // Canonical title per lower-key for meta facets
    const metaTitleCase = new Map<string, string>();
    for (const link of metaLinks) {
      const key = (link.metaobject?.definition?.facetKey || '').trim();
      const title = link.metaobject?.title?.trim();
      if (!key || !title) continue;
      const lk = `${key}::${title.toLowerCase()}`;
      if (!metaTitleCase.has(lk)) metaTitleCase.set(lk, title);
    }

    const attributes: AttributeFacet[] = defs
      .map((d) => {
        const optionCounts = new Map<
          string,
          { label: string; hex?: string | null; count: number }
        >();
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
        for (const [k, set] of countByDefValue) {
          if (!k.startsWith(`${d.id}::`)) continue;
          const value = k.slice(d.id.length + 2);
          if (optionCounts.has(value)) continue;
          const matchOpt = d.options.find(
            (o) =>
              o.value.toLowerCase() === value ||
              o.label.toLowerCase() === value,
          );
          if (matchOpt) continue;
          optionCounts.set(value, {
            label: value,
            hex: null,
            count: set.size,
          });
        }

        // Merge metaobject values for same facet key
        const metaBucket = metaFacetBuckets.get(d.key);
        if (metaBucket) {
          for (const [vk, set] of metaBucket.values) {
            const label =
              metaTitleCase.get(`${d.key}::${vk}`) || vk;
            const existing = [...optionCounts.entries()].find(
              ([val, meta]) =>
                val.toLowerCase() === vk ||
                meta.label.toLowerCase() === vk,
            );
            if (existing) {
              optionCounts.set(existing[0], {
                ...existing[1],
                count: Math.max(existing[1].count, set.size),
              });
            } else {
              optionCounts.set(label, {
                label,
                hex: null,
                count: set.size,
              });
            }
          }
          metaFacetBuckets.delete(d.key);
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
      })
      .filter((f) => f.options.length > 0);

    // Remaining metaobject-only facets (no AttributeDefinition yet)
    for (const [key, bucket] of metaFacetBuckets) {
      const options = [...bucket.values.entries()]
        .map(([vk, set]) => {
          const label = metaTitleCase.get(`${key}::${vk}`) || vk;
          return { value: label, label, hex: null as string | null, count: set.size };
        })
        .filter((o) => o.count > 0)
        .sort((a, b) => a.label.localeCompare(b.label));
      if (!options.length) continue;
      attributes.push({
        key,
        label: bucket.label,
        uiType: AttributeUiType.MULTI_SELECT,
        primary: bucket.primary,
        group: 'metaobject',
        options,
      });
    }

    attributes.sort((a, b) => a.label.localeCompare(b.label));

    const sortStr = (a: string, b: string) => a.localeCompare(b);
    const sizeOrder = await this.sizeOrderMap();
    const sortedSizes = this.sortSizes(
      [...sizes].map((value) => ({ value, label: value })),
      sizeOrder,
    ).map((s) => s.value);
    return {
      categories: [...categories].sort(sortStr),
      collections: [...collections].sort(sortStr),
      occasions: [...occasions].sort(sortStr),
      colors: [...colors].sort(sortStr),
      fabrics: [...fabrics].sort(sortStr),
      sizes: sortedSizes,
      price: {
        min: Number.isFinite(minPaise) ? Math.round(minPaise / 100) : 0,
        max: maxPaise > 0 ? Math.round(maxPaise / 100) : 0,
      },
      attributes,
    };
  }

  async facetSchema() {
    const [defs, metaDefs] = await Promise.all([
      this.prisma.attributeDefinition.findMany({
        where: { active: true, filterable: true },
        include: {
          options: {
            where: { active: true },
            orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
          },
        },
        orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
      }),
      this.prisma.metaobjectDefinition.findMany({
        where: { active: true, facetKey: { not: null } },
        include: {
          entries: {
            where: { active: true },
            orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
            select: { title: true, handle: true },
          },
        },
        orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
      }),
    ]);

    const attrKeys = new Set(defs.map((d) => d.key));
    const attributes = defs.map((d) => ({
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
    }));

    for (const m of metaDefs) {
      const key = (m.facetKey || '').trim();
      if (!key || attrKeys.has(key)) continue;
      attributes.push({
        key,
        label: m.label,
        uiType: AttributeUiType.MULTI_SELECT,
        primary: true,
        group: 'metaobject',
        multi: true,
        options: m.entries.map((e) => ({
          value: e.title,
          label: e.title,
          hex: null as string | null,
        })),
      });
    }

    return { attributes };
  }

  /** Seasonal editions for shop filters (not CatalogOption COLLECTION seeds). */
  async listSeasonalFilterOptions(): Promise<
    { value: string; label: string }[]
  > {
    const rows = await this.prisma.collection.findMany({
      where: {
        status: { in: [CollectionStatus.LIVE, CollectionStatus.ARCHIVED] },
      },
      orderBy: [{ publishAt: 'desc' }, { sortOrder: 'asc' }],
      select: {
        periodCode: true,
        title: true,
        slug: true,
        navLabel: true,
      },
    });
    return rows
      .map((r) => {
        const value = (r.periodCode || r.slug || '').trim();
        if (!value) return null;
        const label =
          r.navLabel?.trim() ||
          (r.periodCode
            ? `${r.title} · ${r.periodCode}`
            : r.title);
        return { value, label };
      })
      .filter((x): x is { value: string; label: string } => Boolean(x));
  }

  /** Storefront slices (merch, carousels) — skips facet aggregation and total count. */
  async listPublishedItems(params?: CatalogListParams): Promise<CatalogProductDto[]> {
    const page = Math.max(1, params?.page ?? 1);
    const pageSize = Math.min(48, Math.max(1, params?.pageSize ?? 24));
    const market = await this.markets.resolve(params?.market);
    const where = await this.buildBaseWhere(params, {
      includeFacetFilters: true,
      marketId: market?.id,
    });
    const orderBy = this.orderBy(params?.sort);

    const [products, hexMap] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: this.plpProductInclude,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.colorHexMap(),
    ]);

    return this.mapProductsToDto(products, hexMap, params?.market, undefined, 'card');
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
    const market = await this.markets.resolve(params?.market);
    const marketId = market?.id;
    const where = await this.buildBaseWhere(params, {
      includeFacetFilters: true,
      marketId,
    });
    const orderBy = this.orderBy(params?.sort);

    const [products, hexMap, total, facets, offerMeta] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: this.plpProductInclude,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.colorHexMap(),
      this.prisma.product.count({ where }),
      this.computeFacetsCached(where, params, marketId),
      this.promotions.shopOfferFilterMeta(marketId),
    ]);

    return {
      items: await this.mapProductsToDto(
        products,
        hexMap,
        params?.market,
        offerMeta,
        'card',
      ),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      facets: {
        ...facets,
        offerFilter: {
          show: offerMeta.showFilter,
          activeCount: offerMeta.productIds.length,
          offers: offerMeta.offers ?? [],
        },
      },
    };
  }

  /** @deprecated use listPublished — kept for internal callers */
  async listPublishedAll(): Promise<CatalogProductDto[]> {
    const res = await this.listPublished({ page: 1, pageSize: 500 });
    return res.items;
  }

  async findPublishedByIds(
    ids: string[],
    marketHandle?: string,
  ): Promise<CatalogProductDto[]> {
    const unique = [...new Set(ids.filter(Boolean))];
    if (!unique.length) return [];
    const hexMap = await this.colorHexMap();
    const products = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.PUBLISHED,
        OR: [{ id: { in: unique } }, { slug: { in: unique } }],
      },
      include: this.publishedProductInclude,
    });
    return this.mapProductsToDto(products, hexMap, marketHandle);
  }

  async getByIdOrSlug(
    idOrSlug: string,
    marketHandle?: string,
  ): Promise<CatalogProductDto> {
    const hexMap = await this.colorHexMap();
    const product = await this.prisma.product.findFirst({
      where: {
        status: ProductStatus.PUBLISHED,
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      include: this.publishedProductInclude,
    });
    if (!product) throw new NotFoundException('Product not found');
    const [dto] = await this.mapProductsToDto([product], hexMap, marketHandle);
    return dto;
  }

  async related(
    idOrSlug: string,
    limit = 4,
    marketHandle?: string,
  ): Promise<CatalogProductDto[]> {
    const product = await this.prisma.product.findFirst({
      where: {
        status: ProductStatus.PUBLISHED,
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      select: { id: true, category: true, collection: true, collections: true },
    });
    if (!product) return [];
    const hexMap = await this.colorHexMap();
    const collectionTokens = [
      product.collection,
      ...(product.collections || []),
    ].filter((t): t is string => Boolean(t?.trim()));
    const related = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.PUBLISHED,
        id: { not: product.id },
        OR: [
          { category: product.category },
          ...collectionTokens.flatMap((t) => [
            { collection: { equals: t, mode: 'insensitive' as const } },
            { collections: { has: t } },
          ]),
        ],
      },
      include: this.publishedProductInclude,
      take: limit,
      orderBy: [{ featuredRank: 'desc' }, { createdAt: 'desc' }],
    });
    return this.mapProductsToDto(related, hexMap, marketHandle);
  }

  /** Linked pieces for PDP “Complete the style” — curated list plus reverse links. */
  async completeTheLook(
    idOrSlug: string,
    limit = 6,
    marketHandle?: string,
  ): Promise<CatalogProductDto[]> {
    const product = await this.prisma.product.findFirst({
      where: {
        status: ProductStatus.PUBLISHED,
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      select: { id: true, lookProductIds: true },
    });
    if (!product) return [];

    const forwardIds = this.parseLookProductIds(product.lookProductIds);
    const reverseRows = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.PUBLISHED,
        NOT: { id: product.id },
        lookProductIds: { not: Prisma.DbNull },
      },
      select: { id: true, lookProductIds: true },
      take: 200,
    });
    const reverseIds = reverseRows
      .filter((row) =>
        this.parseLookProductIds(row.lookProductIds).includes(product.id),
      )
      .map((row) => row.id);

    const merged: string[] = [];
    for (const id of [...forwardIds, ...reverseIds]) {
      if (id === product.id || merged.includes(id)) continue;
      merged.push(id);
      if (merged.length >= limit) break;
    }
    if (!merged.length) return [];

    const hexMap = await this.colorHexMap();
    const rows = await this.prisma.product.findMany({
      where: {
        status: ProductStatus.PUBLISHED,
        id: { in: merged },
      },
      include: this.publishedProductInclude,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = merged
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    return this.mapProductsToDto(ordered, hexMap, marketHandle);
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
        authorName: publicReviewAuthorName(r.authorName),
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

  async listReviewedProductIds(userId: string): Promise<{ productIds: string[] }> {
    const rows = await this.prisma.productReview.findMany({
      where: { userId },
      select: { productId: true },
    });
    return { productIds: rows.map((r) => r.productId) };
  }

  async createCustomerReview(
    userId: string,
    productId: string,
    input: CreateProductReviewInput,
  ) {
    const rating = Math.round(Number(input.rating));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new BadRequestException('Rating must be between 1 and 5');
    }
    const body = input.body?.trim() ?? '';
    if (body.length < 3) {
      throw new BadRequestException('Review text is required');
    }
    if (body.length > 4000) {
      throw new BadRequestException('Review text is too long');
    }
    const title = input.title?.trim() || null;
    if (title && title.length > 120) {
      throw new BadRequestException('Title is too long');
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
        'Verify your email before leaving a product review',
      );
    }
    const authorName = user.name?.trim();
    if (!authorName) {
      throw new BadRequestException(
        'Add a display name on your profile before leaving a review',
      );
    }

    let verified = false;
    const orderNumber = input.orderNumber?.trim();
    if (orderNumber) {
      const order = await this.prisma.order.findFirst({
        where: {
          orderNumber,
          userId,
        },
        select: {
          id: true,
          status: true,
          deliveredAt: true,
          items: { select: { productId: true } },
        },
      });
      if (!order) {
        throw new BadRequestException('Order not found for this account');
      }
      const delivered =
        order.status === OrderStatus.DELIVERED || !!order.deliveredAt;
      if (!delivered) {
        throw new BadRequestException(
          'You can only review products from delivered orders',
        );
      }
      const hasProduct = order.items.some((i) => i.productId === product.id);
      if (!hasProduct) {
        throw new BadRequestException(
          'This product was not on the given order',
        );
      }
      verified = true;
    }

    const already = await this.prisma.productReview.findFirst({
      where: { userId, productId: product.id },
      select: { id: true },
    });
    if (already) {
      throw new BadRequestException('You already reviewed this piece');
    }

    const rawImages = (input.images ?? []).slice(0, CUSTOMER_IMAGE_MAX_COUNT);
    const images: { url: string; alt: string | null; sortOrder: number }[] = [];
    for (let i = 0; i < rawImages.length; i++) {
      const url = rawImages[i]?.url?.trim() ?? '';
      if (!url) continue;
      images.push({
        url: assertAllowedMediaUrl(url, this.config),
        alt: rawImages[i]?.alt?.trim()?.slice(0, 200) || null,
        sortOrder: i,
      });
    }

    let review;
    try {
      review = await this.prisma.productReview.create({
        data: {
          productId: product.id,
          userId,
          authorName,
          rating,
          title,
          body,
          verified,
          images: images.length
            ? {
                create: images.map((img) => ({
                  url: img.url,
                  alt: img.alt,
                  sortOrder: img.sortOrder,
                })),
              }
            : undefined,
        },
        include: { images: { orderBy: { sortOrder: 'asc' } } },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new BadRequestException('You already reviewed this piece');
      }
      throw e;
    }

    await this.recomputeProductRating(product.id);

    return {
      id: review.id,
      authorName: review.authorName,
      rating: review.rating,
      title: review.title,
      body: review.body,
      verified: review.verified,
      createdAt: review.createdAt.toISOString(),
      images: review.images.map((img) => ({
        url: img.url,
        alt: img.alt,
      })),
    };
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

  private async sizeOrderMap(): Promise<Map<string, number>> {
    const now = Date.now();
    if (this.sizeOrderCache && now - this.sizeOrderCache.at < 60_000) {
      return this.sizeOrderCache.map;
    }
    const rows = await this.prisma.catalogOption.findMany({
      where: { type: CatalogOptionType.SIZE, active: true },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
      select: { label: true, sortOrder: true },
    });
    const map = new Map<string, number>();
    rows.forEach((r, i) => {
      map.set(r.label.trim().toLowerCase(), r.sortOrder ?? i);
    });
    this.sizeOrderCache = { at: now, map };
    return map;
  }

  private sortSizes<T extends { value: string; label: string }>(
    sizes: T[],
    order: Map<string, number>,
  ): T[] {
    return [...sizes].sort((a, b) => {
      const ra =
        order.get(a.value.trim().toLowerCase()) ??
        order.get(a.label.trim().toLowerCase()) ??
        500;
      const rb =
        order.get(b.value.trim().toLowerCase()) ??
        order.get(b.label.trim().toLowerCase()) ??
        500;
      if (ra !== rb) return ra - rb;
      return a.value.localeCompare(b.value, undefined, { numeric: true });
    });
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

  private async mapProductsToDto(
    products: (Parameters<CatalogService['toDto']>[0] & {
      id: string;
      createdAt?: Date;
      categories?: string[];
      collections?: string[];
      occasions?: string[];
      colors?: string[];
    })[],
    hexMap: Map<string, string>,
    marketHandle?: string,
    offerMeta?: { showFilter: boolean; productIds: string[] },
    mode: 'card' | 'full' = 'full',
  ): Promise<CatalogProductDto[]> {
    if (!products.length) return [];

    const meta =
      offerMeta ??
      (await this.promotions.shopOfferFilterMeta(
        (await this.markets.resolve(marketHandle))?.id,
      ));
    const offerSet = new Set(
      meta.showFilter ? meta.productIds : [],
    );

    const marketPrices = new Map<
      string,
      { pricePaise: number; compareAtPaise: number | null }
    >();
    let resolvedCurrency: string | undefined;

    if (marketHandle) {
      const market = await this.markets.resolve(marketHandle);
      if (market) {
        resolvedCurrency = market.currencyCode;
        const overrides = await this.markets.productPriceMap(
          products.map((p) => p.id),
          market.id,
        );
        for (const product of products) {
          const resolved = this.markets.resolveProductPrice({
            basePricePaise: product.pricePaise,
            baseCompareAtPaise: product.compareAtPaise,
            market,
            manualOverride: overrides.get(product.id) ?? null,
          });
          marketPrices.set(product.id, {
            pricePaise: resolved.pricePaise,
            compareAtPaise: resolved.compareAtPaise,
          });
        }
      }
    }

    const [sizeOrder, newIds, activeSales] = await Promise.all([
      this.sizeOrderMap(),
      this.newCollectionProductIds(),
      this.promotions.getActiveSales(),
    ]);

    return Promise.all(
      products.map(async (product) => {
        const mp = marketPrices.get(product.id);
        const dto = await this.toDtoWithSale(
          product,
          hexMap,
          mp
            ? {
                pricePaise: mp.pricePaise,
                compareAtPaise: mp.compareAtPaise,
              }
            : undefined,
          resolvedCurrency,
          { sizeOrder, newIds, activeSales, mode },
        );
        dto.onOffer = offerSet.has(product.id);
        return dto;
      }),
    );
  }

  private async toDtoWithSale(
    product: Parameters<CatalogService['toDto']>[0] & {
      id: string;
      createdAt?: Date;
      categories?: string[];
      collections?: string[];
      occasions?: string[];
      colors?: string[];
    },
    hexMap: Map<string, string>,
    marketPrices?: { pricePaise: number; compareAtPaise: number | null },
    currencyCode?: string,
    ctx?: {
      sizeOrder: Map<string, number>;
      newIds: Set<string>;
      activeSales: Awaited<ReturnType<PromotionsService['getActiveSales']>>;
      mode: 'card' | 'full';
    },
  ): Promise<CatalogProductDto> {
    const pricePaise = marketPrices?.pricePaise ?? product.pricePaise;
    const compareAtPaise =
      marketPrices?.compareAtPaise ?? product.compareAtPaise;

    const pricing = await this.promotions.effectiveDisplayPrices(
      {
        pricePaise,
        compareAtPaise,
        category: product.category,
        collection: product.collection,
        occasion: product.occasion,
        categories: product.categories,
        collections: product.collections,
        occasions: product.occasions,
      },
      ctx?.activeSales,
    );
    const sizeOrder = ctx?.sizeOrder ?? (await this.sizeOrderMap());
    const dto = this.toDto(
      product,
      hexMap,
      pricing,
      sizeOrder,
      ctx?.mode ?? 'full',
    );
    dto.badges = await this.computeRibbons(product, ctx?.newIds);
    if (currencyCode) dto.currencyCode = currencyCode;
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
      lookProductIds?: unknown;
      isOriginal: boolean;
      pricePaise: number;
      compareAtPaise: number | null;
      rating: number;
      reviewCount: number;
      shadesJson: unknown;
      images: { url: string }[];
      variants: {
        size: string;
        sku?: string;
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
      modelLinks?: {
        wearingSize: string | null;
        fitNote?: string | null;
        model: {
          id: string;
          name: string;
          imageUrl: string | null;
          description?: string | null;
          presentation?: string | null;
          heightLabel?: string | null;
          heightCm?: number | null;
          badgeLabel?: string | null;
          profileJson?: unknown;
          customFieldsJson?: unknown;
          useGenericAvatar?: boolean | null;
        };
      }[];
      badgeLinks?: {
        badge: {
          slug: string;
          label: string;
          iconUrl: string | null;
          sortOrder?: number;
        };
      }[];
    },
    hexMap: Map<string, string>,
    pricing?: {
      price: number;
      compareAtPrice?: number;
      salePercent?: number;
    },
    sizeOrder?: Map<string, number>,
    mode: 'card' | 'full' = 'full',
  ): CatalogProductDto {
    const stock: Record<string, number> = {};
    const rawSizes = product.variants.map((v) => {
      const available = Math.max(0, v.onHand - v.reserved);
      stock[v.size] = available;
      return { value: v.size, label: v.size, sku: v.sku || undefined };
    });
    const sizes = sizeOrder
      ? this.sortSizes(rawSizes, sizeOrder)
      : rawSizes;

    let shades: { name: string; hex: string }[] = [];
    if (mode === 'full' && Array.isArray(product.shadesJson)) {
      shades = (product.shadesJson as { name?: string; hex?: string }[])
        .filter((s) => s?.name && s?.hex)
        .map((s) => ({ name: s.name!, hex: s.hex! }));
    }

    let measurements:
      | {
          unit?: string;
          kind?: string;
          fitNote?: string;
          presetName?: string;
          bySize?: Record<string, Record<string, string>>;
        }
      | undefined;
    if (
      mode === 'full' &&
      product.measurementsJson &&
      typeof product.measurementsJson === 'object'
    ) {
      measurements = product.measurementsJson as {
        unit?: string;
        kind?: string;
        fitNote?: string;
        presetName?: string;
        bySize?: Record<string, Record<string, string>>;
      };
    }

    const color = product.color ?? '';
    const colorHex =
      mode === 'full'
        ? (color && hexMap.get(color.toLowerCase())) ||
          shades.find((s) => s.name.toLowerCase() === color.toLowerCase())
            ?.hex
        : undefined;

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

    const lookProductIds =
      mode === 'full' ? this.parseLookProductIds(product.lookProductIds) : [];

    const images =
      mode === 'card'
        ? product.images.slice(0, 2).map((i) => i.url)
        : product.images.map((i) => i.url);

    const modelLinks =
      mode === 'card'
        ? (product.modelLinks ?? []).slice(0, 1)
        : (product.modelLinks ?? []);

    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      description: mode === 'card' ? '' : product.description,
      price: pricing?.price ?? product.pricePaise / 100,
      compareAtPrice:
        pricing?.compareAtPrice ??
        (product.compareAtPaise
          ? product.compareAtPaise / 100
          : undefined),
      images,
      category: product.category,
      collection: product.collection ?? undefined,
      occasion: product.occasion ?? undefined,
      sizes,
      stock,
      badges: [],
      /** @deprecated prefer badges + isOriginal */
      badge: undefined,
      rating: mode === 'card' ? 0 : product.rating,
      reviewCount: mode === 'card' ? 0 : product.reviewCount,
      fabric: mode === 'card' ? '' : (product.fabric ?? ''),
      color: mode === 'card' ? '' : color,
      colorHex,
      shades,
      care: mode === 'card' ? undefined : (product.care ?? undefined),
      lookProductIds: lookProductIds.length ? lookProductIds : undefined,
      measurements,
      attributes,
      isOriginal: product.isOriginal,
      models: modelLinks.map((l) => ({
        id: l.model.id,
        name: l.model.name,
        imageUrl: l.model.imageUrl,
        description: l.model.description ?? null,
        presentation: mode === 'card' ? null : (l.model.presentation ?? null),
        heightLabel: mode === 'card' ? null : (l.model.heightLabel ?? null),
        heightCm: l.model.heightCm ?? null,
        wearingSize: l.wearingSize,
        fitNote: mode === 'card' ? null : (l.fitNote ?? null),
        badgeLabel: l.model.badgeLabel ?? null,
        profileJson:
          mode === 'card'
            ? null
            : l.model.profileJson && typeof l.model.profileJson === 'object'
              ? (l.model.profileJson as Record<string, unknown>)
              : null,
        customFieldsJson:
          mode === 'card' ? null : (l.model.customFieldsJson ?? null),
        useGenericAvatar:
          mode === 'card' ? null : (l.model.useGenericAvatar ?? null),
      })),
      craftBadges:
        mode === 'card'
          ? undefined
          : (() => {
              const fromMeta = (
                (product as {
                  metaobjectLinks?: {
                    metaobject: {
                      handle: string;
                      title: string;
                      imageUrl: string | null;
                      definition: { type: string };
                    };
                  }[];
                }).metaobjectLinks ?? []
              )
                .filter((l) => l.metaobject.definition.type === 'craft')
                .map((l) => ({
                  slug: l.metaobject.handle,
                  label: l.metaobject.title,
                  iconUrl: l.metaobject.imageUrl,
                }));
              if (fromMeta.length) return fromMeta;
              return [...(product.badgeLinks ?? [])]
                .sort(
                  (a, b) =>
                    (a.badge.sortOrder ?? 0) - (b.badge.sortOrder ?? 0),
                )
                .map((link) => ({
                  slug: link.badge.slug,
                  label: link.badge.label,
                  iconUrl: link.badge.iconUrl,
                }));
            })(),
      metaobjects: (
        (product as {
          metaobjectLinks?: {
            metaobject: {
              id: string;
              handle: string;
              title: string;
              imageUrl: string | null;
              fieldsJson: unknown;
              definition: { type: string; label: string };
            };
          }[];
        }).metaobjectLinks ?? []
      )
        .filter((link) =>
          mode === 'card'
            ? link.metaobject.definition.type === 'audience'
            : true,
        )
        .map((link) => ({
          id: link.metaobject.id,
          handle: link.metaobject.handle,
          title: link.metaobject.title,
          type: link.metaobject.definition.type,
          typeLabel: link.metaobject.definition.label,
          imageUrl: link.metaobject.imageUrl,
          fields:
            mode === 'card'
              ? {}
              : link.metaobject.fieldsJson &&
                  typeof link.metaobject.fieldsJson === 'object'
                ? (link.metaobject.fieldsJson as Record<string, unknown>)
                : {},
        })),
    };
  }
}
