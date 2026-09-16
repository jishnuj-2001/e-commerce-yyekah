/**
 * Additive Dev seed: four LIVE magazines (3 previous + 1 featured home).
 * Does not wipe commerce. Idempotent on slug / periodCode.
 *
 *   npm run seed:magazine-four
 */
import {
  CatalogOptionType,
  CollectionStatus,
  Prisma,
  PrismaClient,
  ProductStatus,
} from '@prisma/client';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config({ path: path.join(__dirname, '../.env') });

const prisma = new PrismaClient();

const CARE =
  'Gentle cold wash. Dry in shade. Colour from plants will soften with wear.';

const SIZES = ['XS', 'S', 'M', 'L', 'XL'] as const;
const MEASURE_CM: Record<string, Record<string, string>> = {
  XS: { bust: '80', waist: '62', hip: '86', length: '92', shoulder: '34', sleeve: '56' },
  S: { bust: '84', waist: '66', hip: '90', length: '94', shoulder: '35', sleeve: '57' },
  M: { bust: '88', waist: '70', hip: '94', length: '96', shoulder: '37', sleeve: '58' },
  L: { bust: '94', waist: '76', hip: '100', length: '98', shoulder: '38', sleeve: '59' },
  XL: { bust: '100', waist: '82', hip: '106', length: '100', shoulder: '40', sleeve: '60' },
};

const LOOK = {
  accent: '#0A0A0A',
  background: '#FFFFFF',
  typography: 'Calm',
  ctaLabel: 'Shop the collection',
  templateId: 'default',
};

type MagSpec = {
  slug: string;
  periodCode: string;
  title: string;
  subtitle: string;
  navLabel: string;
  featuredOnHome: boolean;
  publishAt: Date;
  overviewBody: string;
  lookCount: number;
  overviewCount: number;
  frameCount: number;
  shopCount: number;
  reuseSlugs: string[];
  newProducts: NewProduct[];
};

type NewProduct = {
  slug: string;
  name: string;
  description: string;
  category: string;
  priceInr: number;
  audience: string;
  fabric: string;
  color: string;
  occasion: string;
  techniques: string[];
  fit: string[];
  sleeve: string[];
  neck: string[];
  meta: { audience: string; fit: string; fabric: string; craft: string[] };
};

const MAGAZINES: MagSpec[] = [
  {
    slug: 'loom-and-thread',
    periodCode: 'SS24',
    title: 'Loom and Thread',
    subtitle: 'Handloom cotton with measured embroidery.',
    navLabel: 'Loom',
    featuredOnHome: false,
    publishAt: new Date('2024-03-15T09:00:00+05:30'),
    overviewBody:
      'Each weave carries the rhythm of the loom — irregular, human, alive.',
    lookCount: 2,
    overviewCount: 3,
    frameCount: 2,
    shopCount: 4,
    reuseSlugs: [
      'hl-plant-dye-jacket',
      'hl-sand-trousers',
      'emb-olive-hand-tunic',
      'emb-madder-festive-set',
    ],
    newProducts: [],
  },
  {
    slug: 'natural-dyed-indian',
    periodCode: 'AW24',
    title: 'Natural Dyed Indian',
    subtitle: 'Plant indigo, madder, and bandhani on Indian cotton.',
    navLabel: 'Natural',
    featuredOnHome: false,
    publishAt: new Date('2024-09-20T09:00:00+05:30'),
    overviewBody:
      'Colour from plants and minerals — indigo vats, madder baths, and hand-tied bandhani.',
    lookCount: 3,
    overviewCount: 4,
    frameCount: 3,
      shopCount: 4,
    reuseSlugs: [
      'ndi-indigo-khadi-shirt',
      'ndi-madder-block-kurta',
      'ndi-indigo-breeze-coord',
      'ndi-bandhani-daylight-stole',
    ],
    newProducts: [],
  },
  {
    slug: 'monsoon-indigo',
    periodCode: 'SS25',
    title: 'Monsoon Indigo',
    subtitle: 'Rain-washed vat indigo on khadi and handloom.',
    navLabel: 'Monsoon',
    featuredOnHome: false,
    publishAt: new Date('2025-03-12T09:00:00+05:30'),
    overviewBody:
      'Cloth dipped through the wet season — indigo that sits in the fibre, never on it.',
    lookCount: 3,
    overviewCount: 4,
    frameCount: 0,
    shopCount: 4,
    reuseSlugs: [],
    newProducts: [
      {
        slug: 'ss25-rain-khadi-kurta',
        name: 'Rain Khadi Kurta',
        description:
          'Straight khadi kurta in monsoon indigo. Cut once for SS25.',
        category: 'Kurtas',
        priceInr: 5600,
        audience: 'Women',
        fabric: 'Khadi Cotton',
        color: 'Indigo',
        occasion: 'Everyday',
        techniques: ['natural_dye', 'handloom'],
        fit: ['straight'],
        sleeve: ['full'],
        neck: ['round'],
        meta: {
          audience: 'women',
          fit: 'regular',
          fabric: 'indigo-cloth',
          craft: ['natural-dye', 'handloom'],
        },
      },
      {
        slug: 'ss25-vat-shirt',
        name: 'Vat Indigo Shirt',
        description: 'Unisex vat-dyed shirt. Softens with rain and wear.',
        category: 'Tops',
        priceInr: 4400,
        audience: 'Unisex',
        fabric: 'Khadi Cotton',
        color: 'Indigo',
        occasion: 'Everyday',
        techniques: ['natural_dye', 'handloom'],
        fit: ['regular'],
        sleeve: ['short'],
        neck: ['collar'],
        meta: {
          audience: 'unisex',
          fit: 'regular',
          fabric: 'indigo-cloth',
          craft: ['natural-dye', 'handloom'],
        },
      },
      {
        slug: 'ss25-cloud-trousers',
        name: 'Cloud Handloom Trousers',
        description: 'Relaxed trousers in rain-grey handloom cotton.',
        category: 'Bottoms',
        priceInr: 3800,
        audience: 'Women',
        fabric: 'Handloom Cotton',
        color: 'Grey',
        occasion: 'Everyday',
        techniques: ['handloom'],
        fit: ['relaxed'],
        sleeve: [],
        neck: [],
        meta: {
          audience: 'women',
          fit: 'relaxed',
          fabric: 'handloom-cotton',
          craft: ['handloom'],
        },
      },
      {
        slug: 'ss25-monsoon-set',
        name: 'Monsoon Co-ord',
        description: 'Quiet two-piece in plant indigo. Limited SS25 cut.',
        category: 'Sets',
        priceInr: 7200,
        audience: 'Women',
        fabric: 'Khadi Cotton',
        color: 'Indigo',
        occasion: 'Festive',
        techniques: ['natural_dye', 'handloom'],
        fit: ['straight'],
        sleeve: ['full'],
        neck: ['round'],
        meta: {
          audience: 'women',
          fit: 'relaxed',
          fabric: 'indigo-cloth',
          craft: ['natural-dye', 'handloom'],
        },
      },
    ],
  },
  {
    slug: 'aw26-originals',
    periodCode: 'AW26',
    title: 'AW26 Originals',
    subtitle: 'Winter originals — indigo, madder, and loom-weight cotton.',
    navLabel: 'Originals',
    featuredOnHome: true,
    publishAt: new Date('2026-09-01T09:00:00+05:30'),
    overviewBody:
      'The home edition. Originals dyed and woven once — never remade.',
    lookCount: 3,
    overviewCount: 5,
    frameCount: 3,
    shopCount: 6,
    reuseSlugs: [],
    newProducts: [
      {
        slug: 'aw26-original-kurta',
        name: 'Original Madder Kurta',
        description: 'AW26 original kurta in madder root. Cut once.',
        category: 'Kurtas',
        priceInr: 6200,
        audience: 'Women',
        fabric: 'Hand Block Cotton',
        color: 'Madder',
        occasion: 'Festive',
        techniques: ['hand_block_print', 'natural_dye'],
        fit: ['straight'],
        sleeve: ['full'],
        neck: ['round'],
        meta: {
          audience: 'women',
          fit: 'regular',
          fabric: 'handloom-cotton',
          craft: ['natural-dye', 'hand-block'],
        },
      },
      {
        slug: 'aw26-original-shirt',
        name: 'Original Indigo Shirt',
        description: 'Unisex winter shirt in vat indigo. An AW26 original.',
        category: 'Tops',
        priceInr: 4800,
        audience: 'Unisex',
        fabric: 'Khadi Cotton',
        color: 'Indigo',
        occasion: 'Everyday',
        techniques: ['natural_dye', 'handloom'],
        fit: ['regular'],
        sleeve: ['full'],
        neck: ['collar'],
        meta: {
          audience: 'unisex',
          fit: 'regular',
          fabric: 'indigo-cloth',
          craft: ['natural-dye', 'handloom'],
        },
      },
      {
        slug: 'aw26-loom-jacket',
        name: 'Loom Weight Jacket',
        description: 'Light winter jacket in plant-dyed handloom.',
        category: 'Outerwear',
        priceInr: 8400,
        audience: 'Women',
        fabric: 'Handloom Cotton',
        color: 'Sand',
        occasion: 'Everyday',
        techniques: ['natural_dye', 'handloom'],
        fit: ['relaxed'],
        sleeve: ['full'],
        neck: [],
        meta: {
          audience: 'women',
          fit: 'relaxed',
          fabric: 'handloom-cotton',
          craft: ['natural-dye', 'handloom'],
        },
      },
      {
        slug: 'aw26-thread-trousers',
        name: 'Threadwork Trousers',
        description: 'Relaxed winter trousers with quiet cuff embroidery.',
        category: 'Bottoms',
        priceInr: 4100,
        audience: 'Women',
        fabric: 'Handloom Cotton',
        color: 'Ecru',
        occasion: 'Everyday',
        techniques: ['handloom', 'hand_embroidery'],
        fit: ['relaxed'],
        sleeve: [],
        neck: [],
        meta: {
          audience: 'women',
          fit: 'relaxed',
          fabric: 'handloom-cotton',
          craft: ['handloom', 'hand-embroidery'],
        },
      },
      {
        slug: 'aw26-festive-set',
        name: 'Winter Festive Set',
        description: 'Two-piece original in madder and indigo. AW26 only.',
        category: 'Sets',
        priceInr: 9800,
        audience: 'Women',
        fabric: 'Khadi Cotton',
        color: 'Madder',
        occasion: 'Festive',
        techniques: ['natural_dye', 'hand-embroidery'],
        fit: ['straight'],
        sleeve: ['full'],
        neck: ['round'],
        meta: {
          audience: 'women',
          fit: 'regular',
          fabric: 'handloom-cotton',
          craft: ['natural-dye', 'hand-embroidery'],
        },
      },
      {
        slug: 'aw26-bandhani-dress',
        name: 'Winter Bandhani Dress',
        description: 'Tied bandhani dress in winter indigo. An original.',
        category: 'Dresses',
        priceInr: 7600,
        audience: 'Women',
        fabric: 'Khadi Cotton',
        color: 'Indigo',
        occasion: 'Festive',
        techniques: ['natural_dye'],
        fit: ['straight'],
        sleeve: ['full'],
        neck: ['round'],
        meta: {
          audience: 'women',
          fit: 'regular',
          fabric: 'indigo-cloth',
          craft: ['natural-dye'],
        },
      },
    ],
  },
];

const FEATURED_SLUG = 'aw26-originals';
const SEEDED_SLUGS = MAGAZINES.map((m) => m.slug);

function measurementsJson() {
  return {
    unit: 'cm',
    displayMode: 'auto' as const,
    kind: 'garment',
    presetName: "Women's kurta — XS–XL",
    fitNote: 'Garment measurements · model wears M',
    bySize: MEASURE_CM,
  };
}

function imagesForSlug(slug: string, pool: string[]): string[] {
  if (!pool.length) return [];
  let h = 0;
  for (const c of slug) h = (h * 33 + c.charCodeAt(0)) >>> 0;
  const a = pool[h % pool.length];
  const b = pool[(h + Math.max(1, Math.floor(pool.length / 3))) % pool.length];
  return a === b && pool.length > 1 ? [a, pool[(h + 1) % pool.length]] : [a, b];
}

function uniqueStills(
  rows: { url: string; productId: string }[],
  n: number,
): { url: string; productId: string }[] {
  const seen = new Set<string>();
  const out: { url: string; productId: string }[] = [];
  for (const row of rows) {
    if (!row.url || seen.has(row.url)) continue;
    seen.add(row.url);
    out.push(row);
    if (out.length >= n) break;
  }
  return out;
}

async function ensureCatalogLabel(type: CatalogOptionType, label: string) {
  await prisma.catalogOption.upsert({
    where: { type_label: { type, label } },
    update: {},
    create: { type, label, sortOrder: 0 },
  });
}

async function attachProductAttributes(
  productId: string,
  groups: { key: string; values?: string[] }[],
  defByKey: Record<string, { id: string }>,
) {
  for (const g of groups) {
    if (!g.values?.length) continue;
    const def = defByKey[g.key];
    if (!def) continue;
    const existing = await prisma.productAttribute.findUnique({
      where: {
        productId_definitionId: { productId, definitionId: def.id },
      },
    });
    if (existing) continue;
    const attr = await prisma.productAttribute.create({
      data: {
        productId,
        definitionId: def.id,
        valuesJson: g.values,
      },
    });
    for (const value of g.values) {
      await prisma.productAttributeValue.create({
        data: {
          productId,
          attributeId: attr.id,
          definitionId: def.id,
          value,
        },
      });
    }
  }
}

async function ensureProduct(
  spec: NewProduct,
  periodCode: string,
  imagePool: string[],
  warehouseId: string,
  defByKey: Record<string, { id: string }>,
  meta: Record<string, Record<string, string>>,
  models: { id: string; presentation: string | null }[],
) {
  const found = await prisma.product.findUnique({ where: { slug: spec.slug } });
  const portrait = imagesForSlug(spec.slug, imagePool);
  const imageUrls = portrait.slice(0, 2);
  const audience = spec.audience;
  const audiences =
    audience === 'Unisex' ? ['Unisex', 'Women'] : [audience];

  if (found) {
    await prisma.product.update({
      where: { id: found.id },
      data: {
        name: spec.name,
        description: spec.description,
        category: spec.category,
        categories: [spec.category],
        collection: periodCode,
        collections: [periodCode],
        fabric: spec.fabric,
        fabrics: [spec.fabric],
        color: spec.color,
        colors: [spec.color],
        occasion: spec.occasion,
        occasions: [spec.occasion],
        audience,
        audiences,
        care: CARE,
        isOriginal: true,
        status: ProductStatus.PUBLISHED,
        pricePaise: spec.priceInr * 100,
        hsnCode: found.hsnCode || '6109',
        gstRateBps: found.gstRateBps || 500,
        measurementsJson: found.measurementsJson ?? measurementsJson(),
      },
    });
    return found.id;
  }

  const product = await prisma.product.create({
    data: {
      slug: spec.slug,
      name: spec.name,
      description: spec.description,
      category: spec.category,
      categories: [spec.category],
      collection: periodCode,
      collections: [periodCode],
      fabric: spec.fabric,
      fabrics: [spec.fabric],
      color: spec.color,
      colors: [spec.color],
      occasion: spec.occasion,
      occasions: [spec.occasion],
      audience,
      audiences,
      care: CARE,
      isOriginal: true,
      status: ProductStatus.PUBLISHED,
      pricePaise: spec.priceInr * 100,
      hsnCode: '6109',
      gstRateBps: 500,
      measurementsJson: measurementsJson(),
      images: imageUrls.length
        ? {
            create: imageUrls.map((url, i) => ({
              url,
              sortOrder: i,
              alt: spec.name,
            })),
          }
        : undefined,
      variants: {
        create: SIZES.map((size, i) => ({
          sku: `${spec.slug}-${size}`
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, '')
            .slice(0, 40),
          size,
          onHand: 8 + ((i * 2) % 4),
          reserved: 0,
        })),
      },
    },
    include: { variants: true },
  });

  await attachProductAttributes(
    product.id,
    [
      { key: 'technique', values: spec.techniques },
      { key: 'fit', values: spec.fit },
      { key: 'sleeve', values: spec.sleeve },
      { key: 'neck', values: spec.neck },
    ],
    defByKey,
  );

  const metaIds: string[] = [];
  const push = (type: string, handle: string) => {
    const id = meta[type]?.[handle];
    if (id && !metaIds.includes(id)) metaIds.push(id);
  };
  push('audience', spec.meta.audience);
  push('fit', spec.meta.fit);
  push('fabric_family', spec.meta.fabric);
  for (const craft of spec.meta.craft) push('craft', craft);
  if (metaIds.length) {
    await prisma.productMetaobjectLink.createMany({
      data: metaIds.map((metaobjectId, sortOrder) => ({
        productId: product.id,
        metaobjectId,
        sortOrder,
      })),
      skipDuplicates: true,
    });
  }

  const womenModel =
    models.find((m) => m.presentation === 'female') || models[0];
  const menModel = models.find((m) => m.presentation === 'male');
  const links =
    audience === 'Unisex' && menModel && womenModel
      ? [
          { productId: product.id, modelId: menModel.id, sortOrder: 0, wearingSize: 'M', fitNote: 'Shared cut. Wears true to size.' },
          { productId: product.id, modelId: womenModel.id, sortOrder: 1, wearingSize: 'M', fitNote: 'Shared cut. Wears true to size.' },
        ]
      : womenModel
        ? [
            {
              productId: product.id,
              modelId: womenModel.id,
              sortOrder: 0,
              wearingSize: 'M',
              fitNote: 'Model wears M. Ease through the body.',
            },
          ]
        : [];
  if (links.length) {
    await prisma.productModel.createMany({ data: links, skipDuplicates: true });
  }

  for (const v of product.variants) {
    await prisma.stockLevel.upsert({
      where: {
        warehouseId_variantId: { warehouseId, variantId: v.id },
      },
      update: { onHand: v.onHand, reserved: 0 },
      create: {
        warehouseId,
        variantId: v.id,
        onHand: v.onHand,
        reserved: 0,
      },
    });
  }

  return product.id;
}

function magazineSections(opts: {
  spec: MagSpec;
  hero: string;
  mobileHero: string;
  lookStills: { url: string; productId: string }[];
  overviewStills: string[];
  frameStills: { url: string; productId: string }[];
  shopIds: string[];
}) {
  const shopHref = `/shop?collection=${encodeURIComponent(opts.spec.periodCode)}`;
  return [
    {
      key: 'hero',
      type: 'hero',
      visible: true,
      title: opts.spec.title,
      body: opts.spec.subtitle,
      imageUrl: opts.hero,
      mobileImageUrl: opts.mobileHero,
      videoUrl: '',
      mobileVideoUrl: '',
      viewportHeightPct: 100,
      contentPosition: 'bottom-left',
      imageFit: 'cover',
      imagePosition: 'center',
      titleMode: 'text',
      titleInImage: true,
      ctaLabel: 'Explore Collection',
      ctaHref: shopHref,
      gradientSides: {
        top: false,
        bottom: true,
        left: false,
        right: false,
        intensity: 42,
      },
    },
    {
      key: 'stories',
      type: 'stories',
      visible: true,
      title: '',
      body: '',
      cards: opts.lookStills.map((s) => ({
        imageUrl: s.url,
        title: '',
        productId: s.productId,
      })),
    },
    {
      key: 'overview',
      type: 'overview',
      visible: true,
      title: '',
      body: opts.spec.overviewBody,
      galleryUrls: opts.overviewStills,
      productIds: opts.shopIds.slice(0, opts.overviewStills.length),
    },
    {
      key: 'reels',
      type: 'reels',
      visible: true,
      title: '',
      cards: opts.frameStills.map((s) => ({
        imageUrl: s.url,
        videoUrl: '',
        productId: s.productId,
      })),
    },
    {
      key: 'shop',
      type: 'product_rail',
      visible: true,
      title: 'Designer\'s Picks',
      body: '',
      ctaLabel: 'Shop the collection',
      ctaHref: shopHref,
      productIds: opts.shopIds.slice(0, opts.spec.shopCount),
    },
    {
      key: 'editions',
      type: 'other_collections',
      visible: true,
      title: '',
      body: '',
    },
  ];
}

async function main() {
  const warehouse =
    (await prisma.warehouse.findFirst({ where: { isPrimary: true } })) ||
    (await prisma.warehouse.findFirst());
  if (!warehouse) {
    throw new Error('No warehouse — run a commerce seed first.');
  }

  const defs = await prisma.attributeDefinition.findMany();
  const defByKey = Object.fromEntries(defs.map((d) => [d.key, d]));
  const metaRows = await prisma.metaobject.findMany({
    select: { id: true, handle: true, definition: { select: { type: true } } },
  });
  const meta: Record<string, Record<string, string>> = {};
  for (const row of metaRows) {
    const type = row.definition.type;
    meta[type] ||= {};
    meta[type][row.handle] = row.id;
  }
  const models = await prisma.modelProfile.findMany({
    select: { id: true, name: true, presentation: true },
  });

  const existingImages = await prisma.productImage.findMany({
    take: 40,
    orderBy: { sortOrder: 'asc' },
    select: { url: true },
  });
  const imagePool = existingImages.map((i) => i.url).filter(Boolean);
  if (!imagePool.length) {
    const cols = await prisma.collection.findMany({
      select: { coverImageUrl: true, heroImageUrl: true, mobileHeroImageUrl: true },
    });
    for (const c of cols) {
      for (const u of [c.coverImageUrl, c.heroImageUrl, c.mobileHeroImageUrl]) {
        if (u) imagePool.push(u);
      }
    }
  }

  for (const label of [
    'SS24',
    'AW24',
    'SS25',
    'AW26',
    'LOOM',
    'NATURAL',
    'Kurtas',
    'Sets',
    'Dresses',
    'Tops',
    'Bottoms',
    'Outerwear',
    'Women',
    'Unisex',
    'Indigo',
    'Madder',
    'Sand',
    'Ecru',
    'Grey',
    'Everyday',
    'Festive',
    ...SIZES,
  ]) {
    const type: CatalogOptionType =
      ['SS24', 'AW24', 'SS25', 'AW26', 'LOOM', 'NATURAL'].includes(label)
        ? CatalogOptionType.COLLECTION
        : ['Women', 'Unisex'].includes(label)
          ? CatalogOptionType.AUDIENCE
          : SIZES.includes(label as (typeof SIZES)[number])
            ? CatalogOptionType.SIZE
            : ['Indigo', 'Madder', 'Grey', 'Sand', 'Ecru'].includes(label)
              ? CatalogOptionType.COLOR
              : ['Everyday', 'Festive'].includes(label)
                ? CatalogOptionType.OCCASION
                : CatalogOptionType.CATEGORY;
    try {
      await ensureCatalogLabel(type, label);
    } catch {
      /* option type may not exist in this env */
    }
  }

  await prisma.collection.updateMany({
    where: {
      featuredOnHome: true,
      slug: { notIn: SEEDED_SLUGS },
    },
    data: { featuredOnHome: false },
  });

  for (const spec of MAGAZINES) {
    await prisma.collection.updateMany({
      where: { periodCode: spec.periodCode, NOT: { slug: spec.slug } },
      data: { periodCode: null },
    });

    const productIds: string[] = [];
    for (const slug of spec.reuseSlugs) {
      const row = await prisma.product.findUnique({ where: { slug } });
      if (!row) continue;
      await prisma.product.update({
        where: { id: row.id },
        data: {
          collection: spec.periodCode,
          collections: Array.from(
            new Set([...(row.collections || []), spec.periodCode]),
          ),
          status: ProductStatus.PUBLISHED,
        },
      });
      productIds.push(row.id);
    }
    for (const p of spec.newProducts) {
      const id = await ensureProduct(
        p,
        spec.periodCode,
        imagePool,
        warehouse.id,
        defByKey,
        meta,
        models,
      );
      productIds.push(id);
    }

    if (spec.newProducts.length) {
      const siblings = [...productIds];
      for (const id of siblings) {
        const lookIds = siblings.filter((x) => x !== id).slice(0, 3);
        if (!lookIds.length) continue;
        await prisma.product.update({
          where: { id },
          data: { lookProductIds: lookIds },
        });
      }
    }

    const linked = await prisma.product.findMany({
      where: { id: { in: productIds } },
      include: { images: { orderBy: { sortOrder: 'asc' }, take: 2 } },
    });
    const stills = linked
      .map((p) => ({
        url: p.images[0]?.url || imagePool[0] || '',
        productId: p.id,
      }))
      .filter((s) => s.url);
    const extraStills = imagePool.map((url, i) => ({
      url,
      productId: productIds[i % Math.max(1, productIds.length)] || '',
    }));
    const lookStills = uniqueStills(
      stills.concat(extraStills),
      spec.lookCount,
    );
    const overviewStills = uniqueStills(
      stills.map((s) => ({ url: s.url, productId: s.productId })).concat(extraStills),
      spec.overviewCount,
    ).map((s) => s.url);
    const frameStills = uniqueStills(
      extraStills.concat(stills),
      spec.frameCount,
    );
    const shopIds = productIds.slice(0, spec.shopCount);

    const existing = await prisma.collection.findUnique({
      where: { slug: spec.slug },
    });
    const hero =
      existing?.heroImageUrl ||
      stills[0]?.url ||
      imagePool[0] ||
      '';
    const mobileHero =
      existing?.mobileHeroImageUrl ||
      existing?.coverImageUrl ||
      stills[1]?.url ||
      hero;
    const cover = existing?.coverImageUrl || hero;
    const sections = magazineSections({
      spec,
      hero,
      mobileHero,
      lookStills,
      overviewStills,
      frameStills,
      shopIds,
    });

    const data = {
      title: spec.title,
      subtitle: spec.subtitle,
      status: CollectionStatus.LIVE,
      periodCode: spec.periodCode,
      publishAt: spec.publishAt,
      startsAt: spec.publishAt,
      featuredOnHome: spec.featuredOnHome,
      coverImageUrl: cover || null,
      heroImageUrl: hero || null,
      mobileHeroImageUrl: mobileHero || null,
      navLabel: spec.navLabel,
      lookJson: {
        ...LOOK,
        badgeStrip: spec.periodCode,
        announcementEnabled: spec.featuredOnHome,
        announcementText: spec.featuredOnHome
          ? `${spec.title} is live`
          : undefined,
      },
      sectionsJson: sections,
    };

    let collectionId: string;
    if (existing) {
      await prisma.collection.update({
        where: { id: existing.id },
        data: {
          ...data,
          draftJson: Prisma.DbNull,
          editToken: null,
        },
      });
      collectionId = existing.id;
    } else {
      const created = await prisma.collection.create({
        data: { slug: spec.slug, ...data },
      });
      collectionId = created.id;
    }

    await prisma.collectionProduct.deleteMany({
      where: { collectionId },
    });
    if (shopIds.length) {
      await prisma.collectionProduct.createMany({
        data: shopIds.map((productId, sortOrder) => ({
          collectionId,
          productId,
          sortOrder,
        })),
      });
    }
    console.log(
      `  ${spec.slug} (${spec.periodCode}) LIVE · ${shopIds.length} products · looks ${spec.lookCount} · frames ${spec.frameCount}${
        spec.featuredOnHome ? ' · ON HOME' : ''
      }`,
    );
  }

  await prisma.collection.updateMany({
    where: { featuredOnHome: true, NOT: { slug: FEATURED_SLUG } },
    data: { featuredOnHome: false },
  });
  await prisma.collection.update({
    where: { slug: FEATURED_SLUG },
    data: { featuredOnHome: true, status: CollectionStatus.LIVE },
  });

  console.log('Seeded four LIVE magazines. Home is AW26 Originals.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
