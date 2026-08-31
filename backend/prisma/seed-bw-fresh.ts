/**
 * B/W collection-first wipe + reseed (dev).
 * Keeps Cognito / User rows. Wipes commerce + clears media S3 prefixes, then seeds
 * AW26 (LIVE featured), SS25 + AW25 (ARCHIVED, still shoppable).
 *
 *   npm run seed:fresh
 */
import {
  CatalogOptionType,
  CollectionStatus,
  PrismaClient,
  ProductStatus,
} from '@prisma/client';
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config({ path: path.join(__dirname, '../.env') });

const prisma = new PrismaClient();
const MEDIA_DIR = path.join(__dirname, 'seed-media');
const CDN = process.env.MEDIA_CDN_DOMAIN || '';
const BUCKET = process.env.MEDIA_BUCKET || '';
const REGION = process.env.AWS_REGION || 'ap-south-1';
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'] as const;

function publicUrl(key: string) {
  return CDN
    ? `https://${CDN}/${key}`
    : `https://${BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
}

async function wipeS3Prefixes(s3: S3Client, prefixes: string[]) {
  if (!BUCKET) {
    console.warn('MEDIA_BUCKET unset — skip S3 wipe');
    return;
  }
  for (const Prefix of prefixes) {
    let token: string | undefined;
    do {
      const listed = await s3.send(
        new ListObjectsV2Command({
          Bucket: BUCKET,
          Prefix,
          ContinuationToken: token,
        }),
      );
      const keys = (listed.Contents || [])
        .map((o) => o.Key)
        .filter((k): k is string => Boolean(k));
      if (keys.length) {
        await s3.send(
          new DeleteObjectsCommand({
            Bucket: BUCKET,
            Delete: { Objects: keys.map((Key) => ({ Key })) },
          }),
        );
        console.log(`  deleted ${keys.length} objects under ${Prefix}`);
      }
      token = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (token);
  }
}

async function wipeCommerce() {
  console.log('Wiping commerce data (keeping users)…');
  const steps: Array<[string, () => Promise<unknown>]> = [
    ['orderStatusEvent', () => prisma.orderStatusEvent.deleteMany()],
    ['fulfillmentSession', () => prisma.fulfillmentSession.deleteMany()],
    ['fulfillmentLineProgress', () => prisma.fulfillmentLineProgress.deleteMany()],
    ['packLine', () => prisma.packLine.deleteMany()],
    ['shipmentScan', () => prisma.shipmentScan.deleteMany()],
    ['shipment', () => prisma.shipment.deleteMany()],
    ['fulfillmentPack', () => prisma.fulfillmentPack.deleteMany()],
    ['warehouseReassignment', () => prisma.warehouseReassignment.deleteMany()],
    ['deliverySimulationRun', () => prisma.deliverySimulationRun.deleteMany()],
    ['creditNote', () => prisma.creditNote.deleteMany()],
    ['cashLedgerEntry', () => prisma.cashLedgerEntry.deleteMany()],
    ['supportTicketMessage', () => prisma.supportTicketMessage.deleteMany()],
    ['supportTicket', () => prisma.supportTicket.deleteMany()],
    ['orderItem', () => prisma.orderItem.deleteMany()],
    ['order', () => prisma.order.deleteMany()],
    ['inventoryAdjustment', () => prisma.inventoryAdjustment.deleteMany()],
    ['stockLevel', () => prisma.stockLevel.deleteMany()],
    ['wishlistItem', () => prisma.wishlistItem.deleteMany()],
    ['savedCartItem', () => prisma.savedCartItem.deleteMany()],
    ['productInterest', () => prisma.productInterest.deleteMany()],
    ['productModel', () => prisma.productModel.deleteMany()],
    ['productBadge', () => prisma.productBadge.deleteMany()],
    ['productReviewImage', () => prisma.productReviewImage.deleteMany()],
    ['productReview', () => prisma.productReview.deleteMany()],
    ['collectionProduct', () => prisma.collectionProduct.deleteMany()],
    ['collection', () => prisma.collection.deleteMany()],
    ['modelProfile', () => prisma.modelProfile.deleteMany()],
    ['badgeDef', () => prisma.badgeDef.deleteMany()],
    ['customerNote', () => prisma.customerNote.deleteMany()],
    ['otpChallenge', () => prisma.otpChallenge.deleteMany()],
    ['address', () => prisma.address.deleteMany()],
    ['productAttributeValue', () => prisma.productAttributeValue.deleteMany()],
    ['productAttribute', () => prisma.productAttribute.deleteMany()],
    ['productImage', () => prisma.productImage.deleteMany()],
    ['productVariant', () => prisma.productVariant.deleteMany()],
    ['product', () => prisma.product.deleteMany()],
    ['banner', () => prisma.banner.deleteMany()],
    ['saleWindow', () => prisma.saleWindow.deleteMany()],
    ['coupon', () => prisma.coupon.deleteMany()],
    ['siteContent', () => prisma.siteContent.deleteMany()],
    ['processedWebhookEvent', () => prisma.processedWebhookEvent.deleteMany()],
    ['attributeOption', () => prisma.attributeOption.deleteMany()],
    ['attributeDefinition', () => prisma.attributeDefinition.deleteMany()],
    ['catalogOption', () => prisma.catalogOption.deleteMany()],
    ['measurementFieldDef', () => prisma.measurementFieldDef.deleteMany()],
    ['sizeChartPreset', () => prisma.sizeChartPreset.deleteMany()],
  ];
  for (const [name, fn] of steps) {
    try {
      await fn();
    } catch (e) {
      console.warn(`  skip ${name}:`, (e as Error).message?.slice(0, 120));
    }
  }
  console.log('Wipe complete.');
}

async function uploadLocal(
  s3: S3Client,
  localRel: string,
  key: string,
): Promise<string> {
  const localPath = path.join(MEDIA_DIR, localRel);
  if (!fs.existsSync(localPath)) throw new Error(`Missing ${localPath}`);
  const body = fs.readFileSync(localPath);
  const ct = localPath.endsWith('.png') ? 'image/png' : 'image/jpeg';
  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: body,
      ContentType: ct,
    }),
  );
  return publicUrl(key);
}

async function ensureWarehouse() {
  const existing = await prisma.warehouse.findFirst({
    where: { isPrimary: true },
  });
  if (existing) return existing;
  return prisma.warehouse.create({
    data: {
      code: 'BLR-01',
      name: 'Bengaluru Atelier',
      isPrimary: true,
      isActive: true,
      line1: 'Indiranagar',
      city: 'Bengaluru',
      state: 'Karnataka',
      pincode: '560038',
    },
  });
}

type ProductSeed = {
  slug: string;
  name: string;
  description: string;
  category: string;
  priceInr: number;
  images: string[];
  period: 'AW26' | 'SS25' | 'AW25';
};

const PRODUCTS: ProductSeed[] = [
  // AW26 — current
  {
    slug: 'aw26-ink-shirt',
    name: 'Ink Poplin Shirt',
    description: 'Crisp black poplin. Clean collar. Limited AW26 cut.',
    category: 'Tops',
    priceInr: 4200,
    images: ['yyekah-p31-ivory-shirt.png', 'yyekah-g-ivory-shirt-side.png'],
    period: 'AW26',
  },
  {
    slug: 'aw26-ivory-set',
    name: 'Ivory Atelier Set',
    description: 'Soft ivory co-ord. Monochrome season staple.',
    category: 'Sets',
    priceInr: 6800,
    images: ['yyekah-p05-ivory-set.png', 'yyekah-g-ivory-set-side.png'],
    period: 'AW26',
  },
  {
    slug: 'aw26-charcoal-coord',
    name: 'Charcoal Coord',
    description: 'Deep charcoal two-piece. Quiet structure.',
    category: 'Sets',
    priceInr: 7200,
    images: ['yyekah-p34-grey-coord.png', 'yyekah-g-grey-coord-side.png'],
    period: 'AW26',
  },
  {
    slug: 'aw26-slate-jacket',
    name: 'Slate Outer Jacket',
    description: 'Light outer layer in slate black.',
    category: 'Outerwear',
    priceInr: 8900,
    images: ['yyekah-p30-terracotta-jacket.png', 'yyekah-g-terracotta-jacket-side.png'],
    period: 'AW26',
  },
  {
    slug: 'aw26-bone-kurta',
    name: 'Bone Handloom Kurta',
    description: 'Bone white handloom. Soft winter weight.',
    category: 'Kurtas',
    priceInr: 5400,
    images: ['yyekah-m01-ivory-kurta.png', 'yyekah-g-ivory-kurta-side.png'],
    period: 'AW26',
  },
  {
    slug: 'aw26-noir-trousers',
    name: 'Noir Wide Trousers',
    description: 'Black wide trousers. Clean hem.',
    category: 'Bottoms',
    priceInr: 4800,
    images: ['yyekah-p28-sand-trousers.png', 'yyekah-g-sand-palazzo-side.png'],
    period: 'AW26',
  },
  {
    slug: 'aw26-graphite-top',
    name: 'Graphite Soft Top',
    description: 'Soft graphite knit-feel top.',
    category: 'Tops',
    priceInr: 3900,
    images: ['yyekah-m12-grey-top.png', 'yyekah-g-grey-top-side.png'],
    period: 'AW26',
  },
  {
    slug: 'aw26-mono-dress',
    name: 'Mono Column Dress',
    description: 'Column dress in chalk and ink tones.',
    category: 'Dresses',
    priceInr: 7600,
    images: ['yyekah-p36-champagne-dress.png', 'yyekah-g-champagne-dress-side.png'],
    period: 'AW26',
  },
  {
    slug: 'aw26-ink-stole',
    name: 'Ink Texture Stole',
    description: 'Textured stole. Accent for AW26 looks.',
    category: 'Accessories',
    priceInr: 2200,
    images: ['yyekah-p11-texture-scarf.png'],
    period: 'AW26',
  },
  {
    slug: 'aw26-line-shirt',
    name: 'Line Collar Shirt',
    description: 'White line collar shirt. Daily atelier piece.',
    category: 'Tops',
    priceInr: 4100,
    images: ['yyekah-m16-indigo-shirt.png', 'yyekah-g-indigo-shirt-side.png'],
    period: 'AW26',
  },
  // SS25 — prior summer
  {
    slug: 'ss25-linen-kurta',
    name: 'Sun Linen Kurta',
    description: 'Light linen from SS25. Still available while stock lasts.',
    category: 'Kurtas',
    priceInr: 4900,
    images: ['yyekah-p01-sand-kurta.png', 'yyekah-g-sand-set-side.png'],
    period: 'SS25',
  },
  {
    slug: 'ss25-breeze-coord',
    name: 'Breeze Coord',
    description: 'Airy summer coord from SS25.',
    category: 'Sets',
    priceInr: 6400,
    images: ['yyekah-p24-indigo-coord.png', 'yyekah-g-indigo-coord-side.png'],
    period: 'SS25',
  },
  {
    slug: 'ss25-open-dress',
    name: 'Open Air Dress',
    description: 'Soft dress from the linen season.',
    category: 'Dresses',
    priceInr: 5800,
    images: ['yyekah-p25-rose-block-dress.png', 'yyekah-g-rose-dress-side.png'],
    period: 'SS25',
  },
  {
    slug: 'ss25-olive-tunic',
    name: 'Field Olive Tunic',
    description: 'Relaxed tunic. SS25 carry piece.',
    category: 'Tunics',
    priceInr: 4500,
    images: ['yyekah-p26-olive-tunic.png', 'yyekah-g-olive-tunic-side.png'],
    period: 'SS25',
  },
  {
    slug: 'ss25-sand-set',
    name: 'Sand Kurta Set',
    description: 'Sand set from prior summer drop.',
    category: 'Sets',
    priceInr: 6200,
    images: ['yyekah-p23-sand-kurta-set.png', 'yyekah-g-sand-set-side.png'],
    period: 'SS25',
  },
  {
    slug: 'ss25-day-stole',
    name: 'Daylight Stole',
    description: 'Light stole. Remaining stock.',
    category: 'Accessories',
    priceInr: 1900,
    images: ['yyekah-p27-mustard-stole.png', 'yyekah-g-mustard-stole-side.png'],
    period: 'SS25',
  },
  {
    slug: 'ss25-peach-tunic',
    name: 'Soft Peach Tunic',
    description: 'Soft peach tunic from SS25.',
    category: 'Tunics',
    priceInr: 4300,
    images: ['yyekah-p10-peach-tunic.png', 'yyekah-g-peach-tunic-side.png'],
    period: 'SS25',
  },
  {
    slug: 'ss25-wrap-skirt',
    name: 'Light Wrap Skirt',
    description: 'Wrap skirt from the summer drop.',
    category: 'Bottoms',
    priceInr: 3600,
    images: ['yyekah-p20-wrap-skirt.png', 'yyekah-g-wrap-skirt-side.png'],
    period: 'SS25',
  },
  // AW25 — earlier craft winter
  {
    slug: 'aw25-loom-kurta',
    name: 'Loom Story Kurta',
    description: 'Handloom kurta from AW25 craft season.',
    category: 'Kurtas',
    priceInr: 5200,
    images: ['yyekah-p38-coffee-kurta.png', 'yyekah-g-coffee-kurta-side.png'],
    period: 'AW25',
  },
  {
    slug: 'aw25-madder-set',
    name: 'Madder Festive Set',
    description: 'Festive set from AW25. Remaining sizes only.',
    category: 'Sets',
    priceInr: 8800,
    images: ['yyekah-p32-madder-festive-set.png', 'yyekah-g-madder-set-side.png'],
    period: 'AW25',
  },
  {
    slug: 'aw25-indigo-saree',
    name: 'Indigo Handloom Saree',
    description: 'Indigo saree from the craft winter drop.',
    category: 'Sarees',
    priceInr: 9800,
    images: ['yyekah-p29-indigo-saree.png', 'yyekah-g-indigo-saree-side.png'],
    period: 'AW25',
  },
  {
    slug: 'aw25-block-kurta',
    name: 'Block Print Kurta',
    description: 'Hand block kurta. AW25 leftover stock.',
    category: 'Kurtas',
    priceInr: 4700,
    images: ['yyekah-p35-rust-block-kurta.png', 'yyekah-g-rust-kurta-side.png'],
    period: 'AW25',
  },
  {
    slug: 'aw25-olive-jacket',
    name: 'Olive Craft Jacket',
    description: 'Olive jacket from prior winter.',
    category: 'Outerwear',
    priceInr: 8200,
    images: ['yyekah-m06-olive-jacket.png', 'yyekah-g-olive-jacket-side.png'],
    period: 'AW25',
  },
  {
    slug: 'aw25-coffee-coord',
    name: 'Coffee Loom Coord',
    description: 'Coffee tone coord. Earlier season.',
    category: 'Sets',
    priceInr: 7000,
    images: ['yyekah-m05-coffee-coord.png', 'yyekah-g-coffee-coord-side.png'],
    period: 'AW25',
  },
  {
    slug: 'aw25-embroidery-stole',
    name: 'Embroidery Stole',
    description: 'Quiet embroidery stole from AW25.',
    category: 'Accessories',
    priceInr: 2400,
    images: ['yyekah-m10-mustard-stole-worn.png', 'yyekah-g-mustard-stole-side.png'],
    period: 'AW25',
  },
  {
    slug: 'aw25-eucalyptus-dress',
    name: 'Eucalyptus Dress',
    description: 'Soft dress from the craft winter drop.',
    category: 'Dresses',
    priceInr: 6100,
    images: ['yyekah-m08-eucalyptus-dress.png', 'yyekah-g-eucalyptus-dress-side.png'],
    period: 'AW25',
  },
];

async function seedTaxonomy() {
  const cats = [
    'Kurtas',
    'Sets',
    'Dresses',
    'Tunics',
    'Tops',
    'Bottoms',
    'Outerwear',
    'Accessories',
    'Sarees',
  ];
  for (let i = 0; i < cats.length; i++) {
    await prisma.catalogOption.create({
      data: { type: CatalogOptionType.CATEGORY, label: cats[i], sortOrder: i },
    });
  }
  for (const [i, label] of ['AW26', 'SS25', 'AW25'].entries()) {
    await prisma.catalogOption.create({
      data: { type: CatalogOptionType.COLLECTION, label, sortOrder: i },
    });
  }
}

async function seedBadgesAndModels(urls: Record<string, string>) {
  const badges = [
    { slug: 'handloom', label: 'Handloom' },
    { slug: 'natural-dye', label: 'Natural dye' },
    { slug: 'hand-embroidery', label: 'Hand embroidery' },
    { slug: 'hand-block', label: 'Hand block' },
  ];
  for (const [i, b] of badges.entries()) {
    await prisma.badgeDef.create({
      data: { ...b, sortOrder: i, active: true },
    });
  }
  await prisma.modelProfile.create({
    data: {
      name: 'Asha',
      description: 'Wears relaxed fits. Height reference for tops.',
      imageUrl: urls['yyekah-m01-ivory-kurta.png'] || null,
      badgeLabel: 'Atelier',
    },
  });
  await prisma.modelProfile.create({
    data: {
      name: 'Ravi',
      description: 'Wears regular fits. Height reference for shirts.',
      imageUrl: urls['yyekah-m16-indigo-shirt.png'] || null,
    },
  });
}

async function seedProducts(
  s3: S3Client,
  warehouseId: string,
  fileUrl: Record<string, string>,
) {
  const byPeriod: Record<string, string[]> = { AW26: [], SS25: [], AW25: [] };

  for (const p of PRODUCTS) {
    const imageUrls: string[] = [];
    for (const file of p.images) {
      if (!fileUrl[file]) {
        const key = `products/${file}`;
        fileUrl[file] = await uploadLocal(s3, file, key);
      }
      imageUrls.push(fileUrl[file]);
    }

    const product = await prisma.product.create({
      data: {
        slug: p.slug,
        name: p.name,
        description: p.description,
        category: p.category,
        collection: p.period,
        collections: [p.period],
        status: ProductStatus.PUBLISHED,
        pricePaise: p.priceInr * 100,
        isOriginal: true,
        images: {
          create: imageUrls.map((url, i) => ({
            url,
            sortOrder: i,
            alt: p.name,
          })),
        },
        variants: {
          create: SIZES.map((size, i) => ({
            sku: `${p.slug}-${size}`.toUpperCase().slice(0, 40),
            size,
            onHand: 4 + ((i * 3) % 6),
            reserved: 0,
          })),
        },
      },
      include: { variants: true },
    });

    for (const v of product.variants) {
      await prisma.stockLevel.create({
        data: {
          warehouseId,
          variantId: v.id,
          onHand: v.onHand,
          reserved: 0,
        },
      });
    }

    byPeriod[p.period].push(product.id);
  }

  // Complete the look: kurta/set → bottoms + stole
  const all = await prisma.product.findMany({
    select: { id: true, category: true, slug: true },
  });
  const bottoms = all.filter((p) =>
    /bottoms|trousers|palazzo|skirt|pants/i.test(`${p.category} ${p.slug}`),
  );
  const accessories = all.filter((p) =>
    /accessories|stole|scarf/i.test(`${p.category} ${p.slug}`),
  );
  const hosts = all.filter((p) =>
    /kurtas|sets|tunics|dresses|tops|outerwear/i.test(p.category),
  );
  for (let i = 0; i < hosts.length; i++) {
    const lookIds = [
      bottoms[i % Math.max(1, bottoms.length)]?.id,
      accessories[i % Math.max(1, accessories.length)]?.id,
    ].filter((id): id is string => Boolean(id) && id !== hosts[i].id);
    if (!lookIds.length) continue;
    await prisma.product.update({
      where: { id: hosts[i].id },
      data: { lookProductIds: lookIds },
    });
  }

  return byPeriod;
}

async function seedCollections(
  s3: S3Client,
  byPeriod: Record<string, string[]>,
) {
  const look = {
    accent: '#0A0A0A',
    background: '#FFFFFF',
    typography: 'Calm',
    ctaLabel: 'Shop the drop',
    badgeStrip: '',
  };

  const specs = [
    {
      periodCode: 'AW26',
      slug: 'aw26-monochrome',
      title: 'Monochrome Atelier',
      subtitle: 'Current season — black, white, and quiet structure.',
      status: CollectionStatus.LIVE,
      featuredOnHome: true,
      startsAt: new Date('2025-09-01'),
      endsAt: new Date('2026-02-28'),
      publishAt: new Date('2025-09-01'),
      folder: 'aw26',
      body: 'Limited winter drop. Quality over quantity — we do not restock.',
    },
    {
      periodCode: 'SS25',
      slug: 'ss25-linen-light',
      title: 'Linen Light',
      subtitle: 'Prior summer — still open to browse and shop.',
      status: CollectionStatus.ARCHIVED,
      featuredOnHome: false,
      startsAt: new Date('2025-02-01'),
      endsAt: new Date('2025-08-31'),
      publishAt: new Date('2025-02-01'),
      folder: 'ss25',
      body: 'Earlier edition — shop in-stock sizes or show interest when sold through.',
    },
    {
      periodCode: 'AW25',
      slug: 'aw25-handloom-stories',
      title: 'Handloom Stories',
      subtitle: 'Craft winter edit — last pieces available.',
      status: CollectionStatus.ARCHIVED,
      featuredOnHome: false,
      startsAt: new Date('2024-09-01'),
      endsAt: new Date('2025-01-31'),
      publishAt: new Date('2024-09-01'),
      folder: 'aw25',
      body: 'Older drop kept open for discovery. Sold-through sizes stay gone.',
    },
  ] as const;

  for (const [i, spec] of specs.entries()) {
    const cover = await uploadLocal(
      s3,
      path.join('collections', spec.folder, 'cover.png'),
      `collections/${spec.folder}/cover.png`,
    );
    const hero = await uploadLocal(
      s3,
      path.join('collections', spec.folder, 'hero.png'),
      `collections/${spec.folder}/hero.png`,
    );

    const productIds = byPeriod[spec.periodCode] || [];
    const collection = await prisma.collection.create({
      data: {
        slug: spec.slug,
        title: spec.title,
        subtitle: spec.subtitle,
        status: spec.status,
        periodCode: spec.periodCode,
        startsAt: spec.startsAt,
        endsAt: spec.endsAt,
        publishAt: spec.publishAt,
        featuredOnHome: spec.featuredOnHome,
        coverImageUrl: cover,
        heroImageUrl: hero,
        navLabel: spec.periodCode,
        sortOrder: i,
        lookJson: { ...look, badgeStrip: spec.periodCode },
        sectionsJson: [
          {
            type: 'hero',
            title: spec.title,
            body: spec.subtitle,
            imageUrl: hero,
            ctaLabel: 'Shop the edition',
            ctaHref: `/shop?collection=${encodeURIComponent(spec.periodCode)}`,
          },
          {
            type: 'editorial',
            title: spec.periodCode,
            body: spec.body,
            imageUrl: cover,
          },
          {
            type: 'product_rail',
            title: 'The pieces',
            body: 'In stock — add to bag. Sold through — show interest on the tile.',
          },
          {
            type: 'quote',
            title: '',
            body: 'Buy less. Choose better. Wear longer.',
          },
        ],
      },
    });

    if (productIds.length) {
      await prisma.collectionProduct.createMany({
        data: productIds.map((productId, idx) => ({
          collectionId: collection.id,
          productId,
          sortOrder: idx,
        })),
      });
    }
    console.log(
      `  ${spec.periodCode} ${spec.status} · ${productIds.length} products`,
    );
  }
}

async function seedContent() {
  await prisma.siteContent.createMany({
    data: [
      {
        key: 'about_body',
        value:
          'YYEKAH releases limited seasonal collections in black, white, and quiet craft. We do not restock sold-out pieces.',
      },
      {
        key: 'policy_pdp_summary',
        value: 'Secure checkout · Taxes included where shown',
      },
    ],
  });
  await prisma.storeSettings.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      storeName: 'YYEKAH',
      brandAccent: '#0A0A0A',
      brandBackground: '#FFFFFF',
      aboutBody:
        'YYEKAH releases limited seasonal collections. Quality over quantity — never restocked.',
      announcement: 'AW26 Monochrome Atelier is live',
      supportEmail: 'hello@yyekah.com',
    },
    update: {
      brandAccent: '#0A0A0A',
      brandBackground: '#FFFFFF',
      aboutBody:
        'YYEKAH releases limited seasonal collections. Quality over quantity — never restocked.',
      announcement: 'AW26 Monochrome Atelier is live',
    },
  });
}

async function main() {
  if (!BUCKET) throw new Error('MEDIA_BUCKET required');
  const s3 = new S3Client({ region: REGION });

  await wipeCommerce();
  console.log('Clearing S3 prefixes…');
  await wipeS3Prefixes(s3, [
    'products/',
    'collections/',
    'site/',
    'brand/',
    'seed/',
  ]);

  const warehouse = await ensureWarehouse();
  console.log('Seeding taxonomy…');
  await seedTaxonomy();

  const fileUrl: Record<string, string> = {};
  console.log('Seeding products…');
  const byPeriod = await seedProducts(s3, warehouse.id, fileUrl);

  console.log('Seeding badges & models…');
  await seedBadgesAndModels(fileUrl);

  console.log('Seeding collections…');
  await seedCollections(s3, byPeriod);

  console.log('Seeding content…');
  await seedContent();

  console.log('Done. AW26 LIVE · SS25/AW25 ARCHIVED · products shoppable.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
