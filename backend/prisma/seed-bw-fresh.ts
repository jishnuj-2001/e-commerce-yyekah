/**
 * Indian craft magazine wipe + reseed (dev).
 * Keeps Cognito / User rows. Wipes commerce + clears media S3 prefixes, then seeds
 * 3 LIVE craft magazines: Natural dyed Indian, Embroidered atelier, Handloom stories.
 * Women + unisex only. Every variant stocked in BLR-01 and DEL-01.
 *
 *   npm run seed:fresh
 */
import {
  AttributeUiType,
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
const SIZES = ['XS', 'S', 'M', 'L', 'XL'] as const;
const SIZES_SL = ['S', 'M', 'L'] as const;

const MEASURE_CM: Record<string, Record<string, string>> = {
  XS: { bust: '80', waist: '62', hip: '86', length: '92', shoulder: '34', sleeve: '56' },
  S: { bust: '84', waist: '66', hip: '90', length: '94', shoulder: '35', sleeve: '57' },
  M: { bust: '88', waist: '70', hip: '94', length: '96', shoulder: '37', sleeve: '58' },
  L: { bust: '94', waist: '76', hip: '100', length: '98', shoulder: '38', sleeve: '59' },
  XL: { bust: '100', waist: '82', hip: '106', length: '100', shoulder: '40', sleeve: '60' },
};

const MEASURE_SL: Record<string, Record<string, string>> = {
  S: MEASURE_CM.S,
  M: MEASURE_CM.M,
  L: MEASURE_CM.L,
};

type PeriodCode = 'NATURAL' | 'ATELIER' | 'HANDLOOM';
type FreeSizeLabel = 'One Size' | 'Free Size';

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

async function ensureWarehouses() {
  let primary = await prisma.warehouse.findFirst({
    where: { isPrimary: true },
  });
  if (!primary) {
    primary = await prisma.warehouse.create({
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

  let secondary = await prisma.warehouse.findFirst({
    where: { code: 'DEL-01' },
  });
  if (!secondary) {
    secondary = await prisma.warehouse.create({
      data: {
        code: 'DEL-01',
        name: 'Delhi Fulfillment',
        isPrimary: false,
        isActive: true,
        line1: 'Okhla Industrial Area',
        city: 'New Delhi',
        state: 'Delhi',
        pincode: '110020',
      },
    });
  }

  return { primary, secondary };
}

type ProductSeed = {
  slug: string;
  name: string;
  description: string;
  category: string;
  priceInr: number;
  images: string[];
  period: PeriodCode;
  audience?: 'Women' | 'Unisex';
  fabric?: string;
  isOriginal?: boolean;
  /** Free-size label when single-variant; omit for multi-size */
  freeSize?: FreeSizeLabel;
  sizesPreset?: 'full' | 'sl';
  techniques?: string[];
  fit?: string[];
  sleeve?: string[];
  neck?: string[];
  /** Badge slugs: handloom | natural-dye | hand-embroidery | hand-block */
  badges?: string[];
};

const PRODUCTS: ProductSeed[] = [
  // —— NATURAL — Natural dyed Indian cotton ——
  {
    slug: 'ndi-indigo-khadi-shirt',
    name: 'Indigo Khadi Shirt',
    description:
      'Plant-indigo khadi shirt. Unisex cut — worn on male and female models.',
    category: 'Tops',
    priceInr: 4200,
    images: ['yyekah-m16-indigo-shirt.png', 'yyekah-g-indigo-shirt-side.png'],
    period: 'NATURAL',
    audience: 'Unisex',
    fabric: 'Khadi Cotton',
    isOriginal: true,
    techniques: ['natural_dye', 'handloom'],
    fit: ['regular'],
    sleeve: ['short'],
    neck: ['collar'],
    badges: ['natural-dye', 'handloom'],
  },
  {
    slug: 'ndi-madder-block-kurta',
    name: 'Madder Block Kurta',
    description: 'Hand block kurta in madder root — soft earth red on cotton.',
    category: 'Kurtas',
    priceInr: 5400,
    images: ['yyekah-p35-rust-block-kurta.png', 'yyekah-g-rust-kurta-side.png'],
    period: 'NATURAL',
    audience: 'Women',
    fabric: 'Hand Block Cotton',
    isOriginal: true,
    techniques: ['hand_block_print', 'natural_dye'],
    fit: ['straight'],
    sleeve: ['full'],
    neck: ['round'],
    badges: ['natural-dye', 'hand-block'],
  },
  {
    slug: 'ndi-indigo-breeze-coord',
    name: 'Indigo Breeze Co-ord',
    description: 'Natural indigo co-ord in breathable khadi. Quiet everyday set.',
    category: 'Sets',
    priceInr: 6800,
    images: ['yyekah-p24-indigo-coord.png', 'yyekah-g-indigo-coord-side.png'],
    period: 'NATURAL',
    audience: 'Women',
    fabric: 'Khadi Cotton',
    isOriginal: true,
    techniques: ['natural_dye', 'handloom'],
    fit: ['straight'],
    sleeve: ['full'],
    badges: ['natural-dye', 'handloom'],
  },
  {
    slug: 'ndi-plant-dye-jacket',
    name: 'Plant Dye Outer Jacket',
    description: 'Light outer layer in plant-dyed cotton. Softened with wear.',
    category: 'Outerwear',
    priceInr: 7900,
    images: [
      'yyekah-p30-terracotta-jacket.png',
      'yyekah-g-terracotta-jacket-side.png',
    ],
    period: 'NATURAL',
    audience: 'Women',
    fabric: 'Handloom Cotton',
    isOriginal: false,
    techniques: ['natural_dye', 'handloom'],
    fit: ['relaxed'],
    sleeve: ['full'],
    badges: ['natural-dye', 'handloom'],
  },
  {
    slug: 'ndi-bandhani-daylight-stole',
    name: 'Bandhani Daylight Stole',
    description: 'Tie-dye bandhani stole. Free size — layer over any look.',
    category: 'Accessories',
    priceInr: 2100,
    images: [
      'yyekah-m10-mustard-stole-worn.png',
      'yyekah-g-mustard-stole-side.png',
    ],
    period: 'NATURAL',
    audience: 'Women',
    fabric: 'Silk Cotton',
    isOriginal: false,
    freeSize: 'Free Size',
    techniques: ['bandhani', 'natural_dye'],
    badges: ['natural-dye'],
  },

  // —— ATELIER — Embroidered atelier ——
  {
    slug: 'emb-olive-hand-tunic',
    name: 'Olive Hand-Embroidered Tunic',
    description: 'Relaxed tunic with quiet hand embroidery at neck and cuff.',
    category: 'Tunics',
    priceInr: 4800,
    images: ['yyekah-p26-olive-tunic.png', 'yyekah-g-olive-tunic-side.png'],
    period: 'ATELIER',
    audience: 'Women',
    fabric: 'Organic Cotton',
    isOriginal: true,
    techniques: ['hand_embroidery'],
    fit: ['regular'],
    sleeve: ['three_quarter'],
    neck: ['round'],
    badges: ['hand-embroidery'],
  },
  {
    slug: 'emb-madder-festive-set',
    name: 'Madder Root Festive Set',
    description: 'Festive set with madder dye and measured hand embroidery.',
    category: 'Sets',
    priceInr: 8800,
    images: [
      'yyekah-p32-madder-festive-set.png',
      'yyekah-g-madder-set-side.png',
      'yyekah-m13-madder-set-pose.png',
    ],
    period: 'ATELIER',
    audience: 'Women',
    fabric: 'Handloom Cotton',
    isOriginal: true,
    techniques: ['hand_embroidery', 'natural_dye', 'handloom'],
    fit: ['regular'],
    sleeve: ['full'],
    neck: ['round'],
    badges: ['hand-embroidery', 'natural-dye', 'handloom'],
  },
  {
    slug: 'emb-festive-thread-kurta',
    name: 'Festive Thread Kurta',
    description: 'Olive festive kurta with hand-thread detail at the placket.',
    category: 'Kurtas',
    priceInr: 6200,
    images: [
      'yyekah-p19-festive-kurta.png',
      'yyekah-g-festive-kurta-side.png',
    ],
    period: 'ATELIER',
    audience: 'Women',
    fabric: 'Handloom Cotton',
    isOriginal: true,
    techniques: ['hand_embroidery', 'handloom'],
    fit: ['regular'],
    sleeve: ['full'],
    neck: ['round'],
    badges: ['hand-embroidery', 'handloom'],
  },
  {
    slug: 'emb-champagne-column-dress',
    name: 'Champagne Column Dress',
    description: 'Column dress with fine embroidery along the neckline.',
    category: 'Dresses',
    priceInr: 7600,
    images: [
      'yyekah-m14-champagne-dress-pose.png',
      'yyekah-g-champagne-dress-side.png',
    ],
    period: 'ATELIER',
    audience: 'Women',
    fabric: 'Mulmul',
    isOriginal: false,
    techniques: ['hand_embroidery'],
    fit: ['a_line'],
    sleeve: ['sleeveless'],
    badges: ['hand-embroidery'],
  },
  {
    slug: 'emb-threadwork-stole',
    name: 'Threadwork Stole',
    description: 'Silk-cotton stole with quiet hand embroidery. One size.',
    category: 'Accessories',
    priceInr: 2400,
    images: ['yyekah-p27-mustard-stole.png', 'yyekah-g-mustard-stole-detail.png'],
    period: 'ATELIER',
    audience: 'Women',
    fabric: 'Silk Cotton',
    isOriginal: false,
    freeSize: 'One Size',
    techniques: ['hand_embroidery'],
    badges: ['hand-embroidery'],
  },

  // —— HANDLOOM — Handloom stories ——
  {
    slug: 'hlm-ivory-handloom-set',
    name: 'Ivory Handloom Co-ord',
    description: 'Soft ivory handloom co-ord. Quiet structure for everyday wear.',
    category: 'Sets',
    priceInr: 6800,
    images: ['yyekah-p05-ivory-set.png', 'yyekah-g-ivory-set-side.png'],
    period: 'HANDLOOM',
    audience: 'Women',
    fabric: 'Handloom Cotton',
    isOriginal: true,
    techniques: ['handloom'],
    fit: ['relaxed'],
    sleeve: ['full'],
    neck: ['round'],
    badges: ['handloom'],
  },
  {
    slug: 'hlm-bone-handloom-kurta',
    name: 'Bone Handloom Kurta',
    description: 'Bone white handloom kurta. Soft weight, relaxed fall.',
    category: 'Kurtas',
    priceInr: 5200,
    images: ['yyekah-m01-ivory-kurta.png', 'yyekah-g-ivory-kurta-side.png'],
    period: 'HANDLOOM',
    audience: 'Women',
    fabric: 'Handloom Cotton',
    isOriginal: true,
    techniques: ['handloom'],
    fit: ['relaxed'],
    sleeve: ['three_quarter'],
    neck: ['round'],
    badges: ['handloom'],
  },
  {
    slug: 'hlm-charcoal-khadi-coord',
    name: 'Charcoal Khadi Co-ord',
    description: 'Deep charcoal khadi two-piece. Unisex — styled on both models.',
    category: 'Sets',
    priceInr: 7200,
    images: ['yyekah-p34-grey-coord.png', 'yyekah-g-grey-coord-side.png'],
    period: 'HANDLOOM',
    audience: 'Unisex',
    fabric: 'Khadi Cotton',
    isOriginal: true,
    techniques: ['handloom'],
    fit: ['straight'],
    sleeve: ['full'],
    badges: ['handloom'],
  },
  {
    slug: 'hlm-wide-palazzo-trousers',
    name: 'Wide Palazzo Trousers',
    description: 'Handloom wide trousers. Clean hem, relaxed fall. S–L.',
    category: 'Bottoms',
    priceInr: 4800,
    images: [
      'yyekah-p28-sand-trousers.png',
      'yyekah-g-sand-palazzo-side.png',
      'yyekah-m11-sand-palazzo.png',
    ],
    period: 'HANDLOOM',
    audience: 'Women',
    fabric: 'Handloom Linen',
    isOriginal: false,
    sizesPreset: 'sl',
    techniques: ['handloom'],
    fit: ['relaxed'],
    badges: ['handloom'],
  },
  {
    slug: 'hlm-olive-loom-jacket',
    name: 'Olive Loom Jacket',
    description: 'Olive handloom overshirt. Unisex cut for shared wardrobes.',
    category: 'Outerwear',
    priceInr: 8200,
    images: ['yyekah-m06-olive-jacket.png', 'yyekah-g-olive-jacket-side.png'],
    period: 'HANDLOOM',
    audience: 'Unisex',
    fabric: 'Handloom Cotton',
    isOriginal: false,
    techniques: ['handloom'],
    fit: ['relaxed'],
    sleeve: ['full'],
    badges: ['handloom'],
  },
  {
    slug: 'hlm-texture-stole',
    name: 'Handloom Texture Stole',
    description: 'Textured handloom stole. Free size — finish any look.',
    category: 'Accessories',
    priceInr: 2200,
    images: ['yyekah-p11-texture-scarf.png'],
    period: 'HANDLOOM',
    audience: 'Women',
    fabric: 'Handloom Cotton',
    isOriginal: false,
    freeSize: 'Free Size',
    techniques: ['handloom'],
    badges: ['handloom'],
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
  for (const [i, label] of ['NATURAL', 'ATELIER', 'HANDLOOM'].entries()) {
    await prisma.catalogOption.create({
      data: { type: CatalogOptionType.COLLECTION, label, sortOrder: i },
    });
  }
  for (const [i, label] of ['Women', 'Unisex'].entries()) {
    await prisma.catalogOption.create({
      data: { type: CatalogOptionType.AUDIENCE, label, sortOrder: i },
    });
  }
  for (const [i, label] of [...SIZES, 'One Size', 'Free Size'].entries()) {
    await prisma.catalogOption.create({
      data: { type: CatalogOptionType.SIZE, label, sortOrder: i },
    });
  }
}

async function seedAttributesAndCharts() {
  const defs: {
    key: string;
    label: string;
    uiType: AttributeUiType;
    primaryFacet?: boolean;
    group?: string;
    options: string[];
  }[] = [
    {
      key: 'neck',
      label: 'Neck',
      uiType: AttributeUiType.SELECT,
      group: 'Fit',
      options: ['Round', 'V-neck', 'Collar', 'Boat'],
    },
    {
      key: 'fit',
      label: 'Fit',
      uiType: AttributeUiType.SELECT,
      group: 'Fit',
      primaryFacet: true,
      options: ['Relaxed', 'Regular', 'Straight', 'A-line'],
    },
    {
      key: 'sleeve',
      label: 'Sleeve',
      uiType: AttributeUiType.SELECT,
      group: 'Fit',
      options: ['Full', 'Three-quarter', 'Short', 'Sleeveless'],
    },
    {
      key: 'technique',
      label: 'Technique',
      uiType: AttributeUiType.MULTI_SELECT,
      group: 'Craft',
      primaryFacet: true,
      options: [
        'Handloom',
        'Hand block print',
        'Natural dye',
        'Hand embroidery',
        'Bandhani',
      ],
    },
  ];

  for (const d of defs) {
    const def = await prisma.attributeDefinition.create({
      data: {
        key: d.key,
        label: d.label,
        uiType: d.uiType,
        multi: d.uiType === AttributeUiType.MULTI_SELECT,
        primaryFacet: d.primaryFacet ?? false,
        group: d.group,
        filterable: true,
        facetable: true,
        showOnPdp: true,
      },
    });
    for (let i = 0; i < d.options.length; i++) {
      const label = d.options[i];
      const value = label.toLowerCase().replace(/[^a-z0-9]+/g, '_');
      await prisma.attributeOption.create({
        data: { definitionId: def.id, label, value, sortOrder: i },
      });
    }
  }

  const fields = [
    ['bust', 'Bust'],
    ['waist', 'Waist'],
    ['hip', 'Hip'],
    ['length', 'Length'],
    ['shoulder', 'Shoulder'],
    ['sleeve', 'Sleeve'],
  ];
  for (let i = 0; i < fields.length; i++) {
    await prisma.measurementFieldDef.create({
      data: { key: fields[i][0], label: fields[i][1], sortOrder: i },
    });
  }

  await prisma.sizeChartPreset.createMany({
    data: [
      {
        name: "Women's kurta — XS–XL",
        unit: 'cm',
        valuesJson: MEASURE_CM,
      },
      {
        name: 'Relaxed bottom — S–L',
        unit: 'cm',
        valuesJson: MEASURE_SL,
      },
    ],
  });
}

function productSizes(p: ProductSeed): readonly string[] {
  if (p.freeSize) return [p.freeSize];
  if (p.sizesPreset === 'sl') return SIZES_SL;
  return SIZES;
}

function measurementsFor(p: ProductSeed) {
  if (p.freeSize) {
    return {
      unit: 'cm',
      displayMode: 'auto' as const,
      kind: 'garment',
      bySize: {},
    };
  }
  const bySize = p.sizesPreset === 'sl' ? MEASURE_SL : MEASURE_CM;
  const presetName =
    p.sizesPreset === 'sl'
      ? 'Relaxed bottom — S–L'
      : "Women's kurta — XS–XL";
  return {
    unit: 'cm',
    displayMode: 'auto' as const,
    kind: 'garment',
    presetName,
    fitNote: 'Garment measurements · model wears M',
    bySize,
  };
}

async function attachProductAttributes(
  productId: string,
  p: ProductSeed,
  defByKey: Record<string, { id: string }>,
) {
  const groups: { key: string; values?: string[] }[] = [
    { key: 'technique', values: p.techniques },
    { key: 'fit', values: p.fit },
    { key: 'sleeve', values: p.sleeve },
    { key: 'neck', values: p.neck },
  ];
  for (const g of groups) {
    if (!g.values?.length) continue;
    const def = defByKey[g.key];
    if (!def) continue;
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

async function seedBadgesAndModels(urls: Record<string, string>) {
  const badges = [
    { slug: 'handloom', label: 'Handloom' },
    { slug: 'natural-dye', label: 'Natural dye' },
    { slug: 'hand-embroidery', label: 'Hand embroidery' },
    { slug: 'hand-block', label: 'Hand block' },
  ];
  const badgeBySlug: Record<string, { id: string }> = {};
  for (const [i, b] of badges.entries()) {
    const row = await prisma.badgeDef.create({
      data: { ...b, sortOrder: i, active: true },
    });
    badgeBySlug[b.slug] = row;
  }
  const asha = await prisma.modelProfile.create({
    data: {
      name: 'Asha',
      presentation: 'female',
      heightCm: 168,
      description: "Wears relaxed fits. Reference for women's pieces.",
      imageUrl: urls['yyekah-m01-ivory-kurta.png'] || null,
      badgeLabel: 'Atelier',
      profileJson: { chest: '86 cm', waist: '68 cm', hips: '92 cm' },
    },
  });
  const ravi = await prisma.modelProfile.create({
    data: {
      name: 'Ravi',
      presentation: 'male',
      heightCm: 178,
      description: 'Wears regular fits. Reference for unisex pieces.',
      imageUrl: urls['yyekah-m16-indigo-shirt.png'] || null,
      profileJson: { chest: '96 cm', waist: '82 cm', hips: '98 cm' },
    },
  });
  return { asha, ravi, badgeBySlug };
}

async function seedProductModelLinks(models: {
  asha: { id: string };
  ravi: { id: string };
}) {
  const slugMeta = new Map(PRODUCTS.map((p) => [p.slug, p]));
  const rows = await prisma.product.findMany({
    select: { id: true, slug: true },
  });

  for (const row of rows) {
    const seed = slugMeta.get(row.slug);
    if (!seed) continue;

    const wearingSize = seed.freeSize || 'M';
    const links =
      seed.audience === 'Unisex'
        ? [
            {
              productId: row.id,
              modelId: models.ravi.id,
              sortOrder: 0,
              wearingSize,
            },
            {
              productId: row.id,
              modelId: models.asha.id,
              sortOrder: 1,
              wearingSize,
            },
          ]
        : [
            {
              productId: row.id,
              modelId: models.asha.id,
              sortOrder: 0,
              wearingSize,
            },
          ];

    await prisma.productModel.createMany({ data: links });
  }
  console.log(`  linked models on ${rows.length} products`);
}

async function seedProducts(
  s3: S3Client,
  warehouses: { primary: { id: string }; secondary: { id: string } },
  fileUrl: Record<string, string>,
  badgeBySlug: Record<string, { id: string }>,
) {
  const defs = await prisma.attributeDefinition.findMany();
  const defByKey = Object.fromEntries(defs.map((d) => [d.key, d]));
  const byPeriod: Record<PeriodCode, string[]> = {
    NATURAL: [],
    ATELIER: [],
    HANDLOOM: [],
  };

  for (let pi = 0; pi < PRODUCTS.length; pi++) {
    const p = PRODUCTS[pi];
    const imageUrls: string[] = [];
    for (const file of p.images) {
      if (!fileUrl[file]) {
        const key = `products/${file}`;
        fileUrl[file] = await uploadLocal(s3, file, key);
      }
      imageUrls.push(fileUrl[file]);
    }

    const sizeList = productSizes(p);
    const audience = p.audience || 'Women';
    const audiences =
      audience === 'Unisex' ? ['Unisex', 'Women'] : [audience];

    const product = await prisma.product.create({
      data: {
        slug: p.slug,
        name: p.name,
        description: p.description,
        category: p.category,
        collection: p.period,
        collections: [p.period],
        fabric: p.fabric || null,
        audience,
        audiences,
        isOriginal: p.isOriginal ?? true,
        status: ProductStatus.PUBLISHED,
        pricePaise: p.priceInr * 100,
        measurementsJson: measurementsFor(p),
        images: {
          create: imageUrls.map((url, i) => ({
            url,
            sortOrder: i,
            alt: p.name,
          })),
        },
        variants: {
          create: sizeList.map((size, i) => ({
            sku: `${p.slug}-${size}`
              .toUpperCase()
              .replace(/[^A-Z0-9]/g, '')
              .slice(0, 40),
            size,
            onHand: p.freeSize ? 24 : 8 + ((i * 2) % 4),
            reserved: 0,
          })),
        },
      },
      include: { variants: true },
    });

    await attachProductAttributes(product.id, p, defByKey);

    if (p.badges?.length) {
      const badgeRows = p.badges
        .map((slug) => badgeBySlug[slug])
        .filter(Boolean)
        .map((b) => ({ productId: product.id, badgeId: b.id }));
      if (badgeRows.length) {
        await prisma.productBadge.createMany({ data: badgeRows });
      }
    }

    // Every variant in both BLR-01 and DEL-01
    for (const v of product.variants) {
      const half = Math.max(1, Math.ceil(v.onHand / 2));
      const rest = Math.max(1, v.onHand - half);
      await prisma.stockLevel.create({
        data: {
          warehouseId: warehouses.primary.id,
          variantId: v.id,
          onHand: half,
          reserved: 0,
        },
      });
      await prisma.stockLevel.create({
        data: {
          warehouseId: warehouses.secondary.id,
          variantId: v.id,
          onHand: rest,
          reserved: 0,
        },
      });
      await prisma.productVariant.update({
        where: { id: v.id },
        data: { onHand: half + rest },
      });
    }

    console.log(`  ${p.slug}: stocked BLR-01 + DEL-01`);
    byPeriod[p.period].push(product.id);
  }

  // Complete the look: any companion products (not accessories-only)
  const all = await prisma.product.findMany({
    select: { id: true, category: true, slug: true, collection: true },
  });
  for (let i = 0; i < all.length; i++) {
    const host = all[i];
    const samePeriod = all.filter(
      (p) => p.collection === host.collection && p.id !== host.id,
    );
    const others = all.filter((p) => p.id !== host.id);
    const pool = samePeriod.length >= 2 ? samePeriod : others;
    const lookIds: string[] = [];
    for (let j = 0; j < pool.length && lookIds.length < 3; j++) {
      const candidate = pool[(i + j + 1) % pool.length];
      if (candidate.id !== host.id && !lookIds.includes(candidate.id)) {
        lookIds.push(candidate.id);
      }
    }
    if (!lookIds.length) continue;
    await prisma.product.update({
      where: { id: host.id },
      data: { lookProductIds: lookIds },
    });
  }

  return byPeriod;
}

type CollectionSpec = {
  periodCode: PeriodCode;
  slug: string;
  title: string;
  subtitle: string;
  navLabel: string;
  featuredOnHome: boolean;
  publishAt: Date;
  /** Reuse existing seed-media/collections/{folder} assets */
  folder: 'aw26' | 'ss25' | 'aw25';
  body: string;
  lookbookTitle: string;
  lookbookBody: string;
  lookbookImage: string;
  mobileHeroImage: string;
  craftStories: { title: string; body: string; image: string }[];
};

async function seedCollections(
  s3: S3Client,
  byPeriod: Record<PeriodCode, string[]>,
  fileUrl: Record<string, string>,
) {
  const look = {
    accent: '#0A0A0A',
    background: '#FFFFFF',
    typography: 'Calm',
    ctaLabel: 'Shop the edit',
    badgeStrip: '',
  };

  const specs: CollectionSpec[] = [
    {
      periodCode: 'NATURAL',
      slug: 'natural-dyed-indian',
      title: 'Natural Dyed Indian',
      subtitle: 'Plant indigo, madder, and bandhani on Indian cotton.',
      navLabel: 'Natural',
      featuredOnHome: true,
      publishAt: new Date('2026-03-01'),
      folder: 'aw26',
      body: 'Colour from plants and minerals — indigo vats, madder baths, and hand-tied bandhani. Soft cotton pieces for women and shared unisex cuts, dyed once and never remade.',
      lookbookTitle: 'Worn in indigo light',
      lookbookBody:
        'Shirts, kurtas, and stoles photographed on female and unisex models — colour that softens with every wash.',
      lookbookImage: 'yyekah-m16-indigo-shirt.png',
      mobileHeroImage: 'yyekah-m13-madder-set-pose.png',
      craftStories: [
        {
          title: 'Natural dye',
          body: 'Plant indigo and madder root — colour that deepens and softens with wear.',
          image: 'yyekah-m16-indigo-shirt.png',
        },
        {
          title: 'Hand block',
          body: 'Carved blocks pressed by hand — each print slightly irregular, never stamped flat.',
          image: 'yyekah-p35-rust-block-kurta.png',
        },
      ],
    },
    {
      periodCode: 'ATELIER',
      slug: 'embroidered-atelier',
      title: 'Embroidered Atelier',
      subtitle: 'Quiet threadwork — festive sets, tunics, and stoles.',
      navLabel: 'Atelier',
      featuredOnHome: false,
      publishAt: new Date('2026-03-01'),
      folder: 'ss25',
      body: 'Needlework done by hand at the atelier — never loud, always considered. Tunics, festive sets, and one-size stoles with thread that catches light without shouting.',
      lookbookTitle: 'Thread in soft light',
      lookbookBody:
        'Photoshoot frames of embroidered necklines and festive colour — crafted for evenings and everyday layering.',
      lookbookImage: 'yyekah-m14-champagne-dress-pose.png',
      mobileHeroImage: 'yyekah-m14-champagne-dress-pose.png',
      craftStories: [
        {
          title: 'Hand embroidery',
          body: 'Quiet threadwork at neck and cuff — measured, never overworked.',
          image: 'yyekah-p26-olive-tunic.png',
        },
        {
          title: 'Festive colour',
          body: 'Madder and olive grounds chosen to hold embroidery without glare.',
          image: 'yyekah-m13-madder-set-pose.png',
        },
      ],
    },
    {
      periodCode: 'HANDLOOM',
      slug: 'handloom-stories',
      title: 'Handloom Stories',
      subtitle: 'Loom rhythm — co-ords, kurtas, and textured layers.',
      navLabel: 'Handloom',
      featuredOnHome: false,
      publishAt: new Date('2026-03-01'),
      folder: 'aw25',
      body: 'Each weave carries the rhythm of the loom — irregular, human, alive. Ivory sets, charcoal khadi, and free-size stoles cut for women and unisex wardrobes.',
      lookbookTitle: 'From loom to lasting wear',
      lookbookBody:
        'Lookbook bands of handloom cotton and linen — pieces meant to soften, not fray.',
      lookbookImage: 'yyekah-m01-ivory-kurta.png',
      mobileHeroImage: 'yyekah-m11-sand-palazzo.png',
      craftStories: [
        {
          title: 'Handloom',
          body: 'Cotton and linen woven slowly — texture you can feel before you see it.',
          image: 'yyekah-m01-ivory-kurta.png',
        },
        {
          title: 'Shared cuts',
          body: 'Unisex khadi and jackets styled across models — one pattern, two wardrobes.',
          image: 'yyekah-m06-olive-jacket.png',
        },
      ],
    },
  ];

  async function ensureFile(file: string) {
    if (!fileUrl[file]) {
      fileUrl[file] = await uploadLocal(s3, file, `products/${file}`);
    }
    return fileUrl[file];
  }

  for (const [i, spec] of specs.entries()) {
    const cover = await uploadLocal(
      s3,
      path.join('collections', spec.folder, 'cover.png'),
      `collections/${spec.slug}/cover.png`,
    );
    const hero = await uploadLocal(
      s3,
      path.join('collections', spec.folder, 'hero.png'),
      `collections/${spec.slug}/hero.png`,
    );
    const mobileHero = await ensureFile(spec.mobileHeroImage);
    const lookbookUrl = await ensureFile(spec.lookbookImage);

    const craftSections = [];
    for (const c of spec.craftStories) {
      const imageUrl = await ensureFile(c.image);
      craftSections.push({
        type: 'craft_story' as const,
        title: c.title,
        body: c.body,
        imageUrl,
        orientation: 'image-left',
        aspect: '4/5',
        preset: 'craft-alternate',
      });
    }

    const productIds = byPeriod[spec.periodCode] || [];
    const collection = await prisma.collection.create({
      data: {
        slug: spec.slug,
        title: spec.title,
        subtitle: spec.subtitle,
        status: CollectionStatus.LIVE,
        periodCode: spec.periodCode,
        publishAt: spec.publishAt,
        startsAt: spec.publishAt,
        featuredOnHome: spec.featuredOnHome,
        coverImageUrl: cover,
        heroImageUrl: hero,
        mobileHeroImageUrl: mobileHero,
        navLabel: spec.navLabel,
        sortOrder: i,
        lookJson: {
          ...look,
          badgeStrip: spec.periodCode,
          ctaLabel: 'Shop the edit',
        },
        sectionsJson: [
          {
            type: 'hero',
            title: spec.title,
            body: spec.subtitle,
            imageUrl: hero,
            mobileImageUrl: mobileHero,
            aspect: 'full',
            height: 'full',
            orientation: 'overlay',
            align: 'center',
            titleMode: 'text',
            titleInImage: true,
            preset: 'hero-fullbleed',
            ctaLabel: 'Shop the edition',
            ctaHref: `/shop?collection=${encodeURIComponent(spec.periodCode)}`,
          },
          {
            type: 'editorial',
            title: spec.navLabel,
            body: spec.body,
            imageUrl: cover,
            orientation: 'image-right',
            align: 'left',
            width: 'contained',
            preset: 'story-aside',
          },
          {
            type: 'product_rail',
            title: 'The pieces',
            body: 'Originals and Selects from this edit — scroll the rail.',
          },
          {
            type: 'lookbook',
            title: spec.lookbookTitle,
            body: spec.lookbookBody,
            imageUrl: lookbookUrl,
            aspect: '21/9',
            orientation: 'overlay',
            align: 'center',
            width: 'full',
            preset: 'mid-wide',
          },
          {
            type: 'product_rail',
            title: 'More from the edit',
            body: 'Complete the look with companions across the magazine.',
          },
          ...craftSections,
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
      `  ${spec.slug} LIVE · ${productIds.length} products · period ${spec.periodCode}`,
    );
  }
}

async function seedContent() {
  await prisma.siteContent.createMany({
    data: [
      {
        key: 'about_body',
        value:
          'YYEKAH releases limited craft magazines in natural dye, hand embroidery, and handloom. Women and unisex pieces — never restocked.',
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
        'Indian craft clothing — natural dye, embroidery, handloom. Limited editions for women and unisex.',
      announcement: 'Natural Dyed Indian, Embroidered Atelier & Handloom Stories are live',
      supportEmail: 'hello@yyekah.com',
    },
    update: {
      brandAccent: '#0A0A0A',
      brandBackground: '#FFFFFF',
      aboutBody:
        'Indian craft clothing — natural dye, embroidery, handloom. Limited editions for women and unisex.',
      announcement: 'Natural Dyed Indian, Embroidered Atelier & Handloom Stories are live',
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

  const warehouses = await ensureWarehouses();
  console.log(
    `Warehouses: ${warehouses.primary.code} (primary), ${warehouses.secondary.code}`,
  );
  console.log('Seeding taxonomy…');
  await seedTaxonomy();
  console.log('Seeding attributes & size charts…');
  await seedAttributesAndCharts();

  const fileUrl: Record<string, string> = {};
  // Badges/models need a few hero images uploaded first for model portraits
  for (const file of [
    'yyekah-m01-ivory-kurta.png',
    'yyekah-m16-indigo-shirt.png',
  ]) {
    fileUrl[file] = await uploadLocal(s3, file, `products/${file}`);
  }

  console.log('Seeding badges & models…');
  const models = await seedBadgesAndModels(fileUrl);

  console.log('Seeding products…');
  const byPeriod = await seedProducts(
    s3,
    warehouses,
    fileUrl,
    models.badgeBySlug,
  );

  console.log('Linking model references…');
  await seedProductModelLinks(models);

  console.log('Seeding collections…');
  await seedCollections(s3, byPeriod, fileUrl);

  console.log('Seeding content…');
  await seedContent();

  const counts = {
    NATURAL: byPeriod.NATURAL.length,
    ATELIER: byPeriod.ATELIER.length,
    HANDLOOM: byPeriod.HANDLOOM.length,
  };
  console.log(
    `Done. 3 LIVE magazines · products NATURAL=${counts.NATURAL} ATELIER=${counts.ATELIER} HANDLOOM=${counts.HANDLOOM} (total ${PRODUCTS.length}) · every variant in BLR-01 + DEL-01.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
