/**
 * Indian craft magazine wipe + reseed (dev).
 * Keeps Cognito / User rows. Wipes commerce + clears media S3 prefixes, then seeds
 * 2 LIVE craft magazines: Natural Dyed Indian (home) and Loom and Thread.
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

type PeriodCode = 'NATURAL' | 'LOOM';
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
    ['inwardLine', () => prisma.inwardLine.deleteMany()],
    ['inwardReceipt', () => prisma.inwardReceipt.deleteMany()],
    ['orderItem', () => prisma.orderItem.deleteMany()],
    ['order', () => prisma.order.deleteMany()],
    ['inventoryAdjustment', () => prisma.inventoryAdjustment.deleteMany()],
    ['stockLevel', () => prisma.stockLevel.deleteMany()],
    ['wishlistItem', () => prisma.wishlistItem.deleteMany()],
    ['savedCartItem', () => prisma.savedCartItem.deleteMany()],
    ['productInterest', () => prisma.productInterest.deleteMany()],
    ['productMetaobjectLink', () => prisma.productMetaobjectLink.deleteMany()],
    ['productModel', () => prisma.productModel.deleteMany()],
    ['productBadge', () => prisma.productBadge.deleteMany()],
    ['productReviewImage', () => prisma.productReviewImage.deleteMany()],
    ['productReview', () => prisma.productReview.deleteMany()],
    ['productQuestionAnswer', () => prisma.productQuestionAnswer.deleteMany()],
    ['productQuestion', () => prisma.productQuestion.deleteMany()],
    ['productMarketPrice', () => prisma.productMarketPrice.deleteMany()],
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
    ['metaobject', () => prisma.metaobject.deleteMany()],
    ['metaobjectDefinition', () => prisma.metaobjectDefinition.deleteMany()],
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
      console.warn(`  skip ${name}:`, (e as Error).message?.replace(/\s+/g, ' ').slice(0, 240));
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
  freeSize?: FreeSizeLabel;
  sizesPreset?: 'full' | 'sl';
  techniques?: string[];
  fit?: string[];
  sleeve?: string[];
  neck?: string[];
  badges?: string[];
  care?: string;
  meta: {
    audience: string;
    fit: string;
    fabric: string;
    craft: string[];
  };
};

const CARE_COTTON =
  'Gentle cold wash. Dry in shade. Colour from plants will soften with wear.';

const PRODUCTS: ProductSeed[] = [
  {
    slug: 'ndi-indigo-khadi-shirt',
    name: 'Indigo Khadi Shirt',
    description:
      'Plant-indigo khadi shirt. Unisex cut — worn on male and female models.',
    category: 'Tops',
    priceInr: 4200,
    images: [
      'products/ndi-indigo-khadi-shirt/front.png',
      'products/ndi-indigo-khadi-shirt/detail.png',
    ],
    period: 'NATURAL',
    audience: 'Unisex',
    fabric: 'Khadi Cotton',
    isOriginal: true,
    techniques: ['natural_dye', 'handloom'],
    fit: ['regular'],
    sleeve: ['short'],
    neck: ['collar'],
    badges: ['natural-dye', 'handloom'],
    care: CARE_COTTON,
    meta: {
      audience: 'unisex',
      fit: 'regular',
      fabric: 'indigo-cloth',
      craft: ['natural-dye', 'handloom'],
    },
  },
  {
    slug: 'ndi-madder-block-kurta',
    name: 'Madder Block Kurta',
    description: 'Hand block kurta in madder root — soft earth red on cotton.',
    category: 'Kurtas',
    priceInr: 5400,
    images: [
      'products/ndi-madder-block-kurta/front.png',
      'products/ndi-madder-block-kurta/detail.png',
    ],
    period: 'NATURAL',
    audience: 'Women',
    fabric: 'Hand Block Cotton',
    isOriginal: true,
    techniques: ['hand_block_print', 'natural_dye'],
    fit: ['straight'],
    sleeve: ['full'],
    neck: ['round'],
    badges: ['natural-dye', 'hand-block'],
    care: CARE_COTTON,
    meta: {
      audience: 'women',
      fit: 'regular',
      fabric: 'handloom-cotton',
      craft: ['natural-dye', 'hand-block'],
    },
  },
  {
    slug: 'ndi-indigo-breeze-coord',
    name: 'Indigo Breeze Co-ord',
    description: 'Natural indigo co-ord in breathable khadi. Quiet everyday set.',
    category: 'Sets',
    priceInr: 6800,
    images: [
      'products/ndi-indigo-breeze-coord/front.png',
      'products/ndi-indigo-breeze-coord/detail.png',
    ],
    period: 'NATURAL',
    audience: 'Women',
    fabric: 'Khadi Cotton',
    isOriginal: true,
    techniques: ['natural_dye', 'handloom'],
    fit: ['straight'],
    sleeve: ['full'],
    badges: ['natural-dye', 'handloom'],
    care: CARE_COTTON,
    meta: {
      audience: 'women',
      fit: 'relaxed',
      fabric: 'indigo-cloth',
      craft: ['natural-dye', 'handloom'],
    },
  },
  {
    slug: 'ndi-bandhani-daylight-stole',
    name: 'Bandhani Daylight Stole',
    description: 'Tie-dye bandhani stole. Free size — layer over any look.',
    category: 'Accessories',
    priceInr: 2100,
    images: [
      'products/ndi-bandhani-daylight-stole/front.png',
      'products/ndi-bandhani-daylight-stole/detail.png',
    ],
    period: 'NATURAL',
    audience: 'Women',
    fabric: 'Silk Cotton',
    isOriginal: false,
    freeSize: 'Free Size',
    techniques: ['bandhani', 'natural_dye'],
    badges: ['natural-dye'],
    care: CARE_COTTON,
    meta: {
      audience: 'women',
      fit: 'one-size',
      fabric: 'indigo-cloth',
      craft: ['natural-dye'],
    },
  },
  {
    slug: 'emb-olive-hand-tunic',
    name: 'Olive Hand-Embroidered Tunic',
    description: 'Relaxed tunic with quiet hand embroidery at neck and cuff.',
    category: 'Tunics',
    priceInr: 4800,
    images: [
      'products/emb-olive-hand-tunic/front.png',
      'products/emb-olive-hand-tunic/detail.png',
    ],
    period: 'LOOM',
    audience: 'Women',
    fabric: 'Organic Cotton',
    isOriginal: true,
    techniques: ['hand_embroidery'],
    fit: ['regular'],
    sleeve: ['three_quarter'],
    neck: ['round'],
    badges: ['hand-embroidery'],
    care: CARE_COTTON,
    meta: {
      audience: 'women',
      fit: 'regular',
      fabric: 'handloom-cotton',
      craft: ['hand-embroidery'],
    },
  },
  {
    slug: 'emb-madder-festive-set',
    name: 'Madder Root Festive Set',
    description: 'Festive set with madder dye and measured hand embroidery.',
    category: 'Sets',
    priceInr: 8800,
    images: [
      'products/emb-madder-festive-set/front.png',
      'products/emb-madder-festive-set/detail.png',
    ],
    period: 'LOOM',
    audience: 'Women',
    fabric: 'Handloom Cotton',
    isOriginal: true,
    techniques: ['hand_embroidery', 'natural_dye', 'handloom'],
    fit: ['regular'],
    sleeve: ['full'],
    neck: ['round'],
    badges: ['hand-embroidery', 'natural-dye', 'handloom'],
    care: CARE_COTTON,
    meta: {
      audience: 'women',
      fit: 'regular',
      fabric: 'handloom-cotton',
      craft: ['hand-embroidery', 'natural-dye', 'handloom'],
    },
  },
  {
    slug: 'hl-plant-dye-jacket',
    name: 'Plant Dye Outer Jacket',
    description: 'Light outer layer in plant-dyed cotton. Softened with wear.',
    category: 'Outerwear',
    priceInr: 7900,
    images: [
      'products/hl-plant-dye-jacket/front.png',
      'products/hl-plant-dye-jacket/detail.png',
    ],
    period: 'LOOM',
    audience: 'Women',
    fabric: 'Handloom Cotton',
    isOriginal: false,
    techniques: ['natural_dye', 'handloom'],
    fit: ['relaxed'],
    sleeve: ['full'],
    badges: ['natural-dye', 'handloom'],
    care: CARE_COTTON,
    meta: {
      audience: 'women',
      fit: 'relaxed',
      fabric: 'handloom-cotton',
      craft: ['natural-dye', 'handloom'],
    },
  },
  {
    slug: 'hl-sand-trousers',
    name: 'Sand Handloom Trousers',
    description: 'Relaxed handloom cotton trousers in sand. Cut once per season.',
    category: 'Bottoms',
    priceInr: 3600,
    images: [
      'products/hl-sand-trousers/front.png',
      'products/hl-sand-trousers/detail.png',
    ],
    period: 'LOOM',
    audience: 'Women',
    fabric: 'Handloom Cotton',
    isOriginal: true,
    sizesPreset: 'sl',
    techniques: ['handloom'],
    fit: ['relaxed'],
    badges: ['handloom'],
    care: CARE_COTTON,
    meta: {
      audience: 'women',
      fit: 'relaxed',
      fabric: 'handloom-cotton',
      craft: ['handloom'],
    },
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
  for (const [i, label] of ['NATURAL', 'LOOM'].entries()) {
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

type MetaIndex = Record<string, Record<string, string>>;

async function seedMetaobjects(): Promise<MetaIndex> {
  const specs = [
    {
      type: 'audience',
      label: 'Audience',
      facetKey: 'gender' as string | null,
      entries: [
        { handle: 'unisex', title: 'Unisex' },
        { handle: 'women', title: 'Women' },
        { handle: 'men', title: 'Men' },
      ],
    },
    {
      type: 'fit',
      label: 'Fit',
      facetKey: 'fit' as string | null,
      entries: [
        { handle: 'one-size', title: 'One size' },
        { handle: 'relaxed', title: 'Relaxed' },
        { handle: 'regular', title: 'Regular' },
        { handle: 'straight', title: 'Straight' },
      ],
    },
    {
      type: 'fabric_family',
      label: 'Fabric family',
      facetKey: null as string | null,
      entries: [
        { handle: 'handloom-cotton', title: 'Handloom cotton' },
        { handle: 'linen', title: 'Linen' },
        { handle: 'indigo-cloth', title: 'Indigo cloth' },
      ],
    },
    {
      type: 'craft',
      label: 'Craft',
      facetKey: null as string | null,
      entries: [
        { handle: 'natural-dye', title: 'Natural dye' },
        { handle: 'handloom', title: 'Handloom' },
        { handle: 'hand-embroidery', title: 'Hand embroidery' },
        { handle: 'hand-block', title: 'Hand block' },
      ],
    },
  ];

  const byType: MetaIndex = {};
  for (const [i, spec] of specs.entries()) {
    const def = await prisma.metaobjectDefinition.create({
      data: {
        type: spec.type,
        label: spec.label,
        facetKey: spec.facetKey,
        sortOrder: i,
        fieldSchema: [{ key: 'note', label: 'Note', fieldType: 'text' }],
      },
    });
    const entries: Record<string, string> = {};
    for (const [j, e] of spec.entries.entries()) {
      const row = await prisma.metaobject.create({
        data: {
          definitionId: def.id,
          handle: e.handle,
          title: e.title,
          sortOrder: j,
        },
      });
      entries[e.handle] = row.id;
    }
    byType[spec.type] = entries;
  }
  return byType;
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
      imageUrl: urls['models/asha.png'] || null,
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
      imageUrl: urls['models/ravi.png'] || null,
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
    const fitNote =
      seed.audience === 'Unisex'
        ? 'Shared cut. Wears true to size on both models.'
        : seed.freeSize
          ? 'Free size — drape rather than fitted.'
          : 'Model wears M. Ease through the body.';
    const links =
      seed.audience === 'Unisex'
        ? [
            {
              productId: row.id,
              modelId: models.ravi.id,
              sortOrder: 0,
              wearingSize,
              fitNote,
            },
            {
              productId: row.id,
              modelId: models.asha.id,
              sortOrder: 1,
              wearingSize,
              fitNote,
            },
          ]
        : [
            {
              productId: row.id,
              modelId: models.asha.id,
              sortOrder: 0,
              wearingSize,
              fitNote,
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
  meta: MetaIndex,
) {
  const defs = await prisma.attributeDefinition.findMany();
  const defByKey = Object.fromEntries(defs.map((d) => [d.key, d]));
  const byPeriod: Record<PeriodCode, string[]> = {
    NATURAL: [],
    LOOM: [],
  };

  for (let pi = 0; pi < PRODUCTS.length; pi++) {
    const p = PRODUCTS[pi];
    const imageUrls: string[] = [];
    for (const file of p.images) {
      if (!fileUrl[file]) {
        fileUrl[file] = await uploadLocal(s3, file, file);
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
        fabrics: p.fabric ? [p.fabric] : [],
        audience,
        audiences,
        care: p.care || CARE_COTTON,
        isOriginal: p.isOriginal ?? true,
        status: ProductStatus.PUBLISHED,
        pricePaise: p.priceInr * 100,
        hsnCode: '6109',
        gstRateBps: 500,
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

    const metaIds: string[] = [];
    const pushHandle = (type: string, handle: string) => {
      const id = meta[type]?.[handle];
      if (id && !metaIds.includes(id)) metaIds.push(id);
    };
    pushHandle('audience', p.meta.audience);
    pushHandle('fit', p.meta.fit);
    pushHandle('fabric_family', p.meta.fabric);
    for (const craft of p.meta.craft) pushHandle('craft', craft);
    if (metaIds.length) {
      await prisma.productMetaobjectLink.createMany({
        data: metaIds.map((metaobjectId, sortOrder) => ({
          productId: product.id,
          metaobjectId,
          sortOrder,
        })),
      });
    }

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
  body: string;
  stories: { file: string; title: string }[];
  overviewGallery: string[];
  reels: { file: string }[];
  lookbook: string[];
  craftFile: string;
  craftTitle: string;
  craftBody: string;
  craftCards: { title: string; body: string }[];
  closeTitle: string;
  closeBody: string;
};

async function seedCollections(
  s3: S3Client,
  byPeriod: Record<PeriodCode, string[]>,
  fileUrl: Record<string, string>,
) {
  async function media(rel: string) {
    if (!fileUrl[rel]) {
      fileUrl[rel] = await uploadLocal(s3, rel, rel);
    }
    return fileUrl[rel];
  }

  const look = {
    accent: '#0A0A0A',
    background: '#FFFFFF',
    typography: 'Calm',
    ctaLabel: 'Shop the edition',
    templateId: 'default',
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
      body: 'Colour from plants and minerals — indigo vats, madder baths, and hand-tied bandhani. Soft cotton pieces for women and shared unisex cuts, dyed once and never remade.',
      stories: [
        { file: 'story-01.png', title: 'Indigo vat' },
        { file: 'story-02.png', title: 'Madder cloth' },
        { file: 'story-03.png', title: 'Bandhani light' },
      ],
      overviewGallery: ['cover.png', 'lookbook-01.png', 'lookbook-02.png'],
      reels: [{ file: 'reel-01.png' }, { file: 'lookbook-01.png' }],
      lookbook: [
        'lookbook-01.png',
        'lookbook-02.png',
        'lookbook-03.png',
        'cover.png',
      ],
      craftFile: 'craft-01.png',
      craftTitle: 'Dye that lives on cloth',
      craftBody:
        'Indigo and madder take time. Cloth is dipped, rested, and dried in shade so colour sits in the fibre rather than on it. Each piece keeps the slight irregularity of the vat.',
      craftCards: [
        {
          title: 'Natural dye',
          body: 'Plant indigo and madder root — colour that deepens and softens with wear.',
        },
        {
          title: 'Hand block',
          body: 'Carved blocks pressed by hand — each print slightly irregular, never stamped flat.',
        },
      ],
      closeTitle: 'Colour from the vat, not the mill.',
      closeBody: 'Shop the Natural Dyed Indian edition — limited pieces, never restocked.',
    },
    {
      periodCode: 'LOOM',
      slug: 'loom-and-thread',
      title: 'Loom and Thread',
      subtitle: 'Handloom cotton with measured embroidery.',
      navLabel: 'Loom',
      featuredOnHome: false,
      publishAt: new Date('2026-03-01'),
      body: 'Each weave carries the rhythm of the loom — irregular, human, alive. Tunics, festive sets, jackets, and trousers finished with quiet threadwork. Cut once per season.',
      stories: [
        { file: 'story-01.png', title: 'Loom light' },
        { file: 'story-02.png', title: 'Needlework' },
        { file: 'story-03.png', title: 'Sand weave' },
      ],
      overviewGallery: ['cover.png', 'lookbook-01.png', 'lookbook-02.png'],
      reels: [{ file: 'reel-01.png' }, { file: 'lookbook-02.png' }],
      lookbook: [
        'lookbook-01.png',
        'lookbook-02.png',
        'lookbook-03.png',
        'cover.png',
      ],
      craftFile: 'craft-01.png',
      craftTitle: 'Thread on a living weave',
      craftBody:
        'Cloth comes off the loom with a slight unevenness. Embroidery follows that grain — never loud, always considered. Pieces meant to soften, not fray.',
      craftCards: [
        {
          title: 'Handloom',
          body: 'Cotton woven slowly — texture you can feel before you see it.',
        },
        {
          title: 'Hand embroidery',
          body: 'Quiet threadwork at neck and cuff — measured, never overworked.',
        },
      ],
      closeTitle: 'From loom to lasting wear.',
      closeBody: 'Shop Loom and Thread — handloom and embroidery, cut once.',
    },
  ];

  for (const [i, spec] of specs.entries()) {
    const folder = `collections/${spec.slug}`;
    const cover = await media(`${folder}/cover.png`);
    const hero = await media(`${folder}/hero.png`);
    const heroMobile = await media(`${folder}/hero-mobile.png`);
    const craftStill = await media(`${folder}/${spec.craftFile}`);
    const storyCards = [];
    for (const s of spec.stories) {
      storyCards.push({
        imageUrl: await media(`${folder}/${s.file}`),
        title: s.title,
        videoUrl: '',
      });
    }
    const overviewGallery = [];
    for (const f of spec.overviewGallery) {
      overviewGallery.push(await media(`${folder}/${f}`));
    }
    const reelStills = [];
    for (const r of spec.reels) {
      reelStills.push(await media(`${folder}/${r.file}`));
    }
    const lookbookGallery = [];
    for (const f of spec.lookbook) {
      lookbookGallery.push(await media(`${folder}/${f}`));
    }

    const productIds = byPeriod[spec.periodCode] || [];
    const shopHref = `/shop?collection=${encodeURIComponent(spec.periodCode)}`;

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
        mobileHeroImageUrl: heroMobile,
        navLabel: spec.navLabel,
        sortOrder: i,
        lookJson: {
          ...look,
          badgeStrip: spec.periodCode,
          announcementEnabled: spec.featuredOnHome,
          announcementText: spec.featuredOnHome
            ? `${spec.title} is live`
            : undefined,
        },
        sectionsJson: [
          {
            key: 'hero',
            type: 'hero',
            visible: true,
            title: spec.title,
            body: spec.subtitle,
            imageUrl: hero,
            mobileImageUrl: heroMobile,
            videoUrl: '',
            mobileVideoUrl: '',
            aspect: '16/9',
            height: 'full',
            viewportHeightPct: 100,
            contentPosition: 'bottom-left',
            imageFit: 'cover',
            imagePosition: 'center',
            titleMode: 'text',
            titleInImage: true,
            ctaLabel: 'Shop the edition',
            ctaHref: shopHref,
            gradientSides: {
              top: false,
              bottom: true,
              left: false,
              right: false,
              intensity: 42,
            },
            reveal: 'fade',
            revealText: 'fade',
            revealMedia: 'fade',
          },
          {
            key: 'stories',
            type: 'stories',
            visible: true,
            title: 'Looks',
            videoUrl: '',
            cards: storyCards,
            reveal: 'fade-up',
          },
          {
            key: 'overview',
            type: 'overview',
            visible: true,
            title: spec.title,
            body: spec.body,
            galleryUrls: overviewGallery,
            reveal: 'fade-up',
          },
          {
            key: 'reels',
            type: 'reels',
            visible: true,
            title: 'Frames',
            videoUrl: '',
            cards: [...reelStills, ...lookbookGallery]
              .filter((url, i, arr) => arr.indexOf(url) === i)
              .slice(0, 3)
              .map((imageUrl) => ({ imageUrl, videoUrl: '' })),
            aspect: '9/16',
            reveal: 'fade-up',
          },
          {
            key: 'lookbook',
            type: 'lookbook',
            visible: true,
            title: 'Lookbook',
            galleryUrls: lookbookGallery.slice(0, 3),
            productIds,
            videoUrl: '',
            reveal: 'fade-up',
          },
          {
            key: 'shop',
            type: 'product_rail',
            visible: true,
            title: 'The pieces',
            body: 'Originals and Selects from this edition.',
            productIds,
            reveal: 'fade-up',
          },
          {
            key: 'craft',
            type: 'craft_notes',
            visible: true,
            title: spec.craftTitle,
            body: spec.craftBody,
            imageUrl: craftStill,
            videoUrl: '',
            craftMode: 'auto',
            cards: spec.craftCards.map((c, i) => ({
              ...c,
              imageUrl:
                i === 0
                  ? craftStill
                  : lookbookGallery[2] || lookbookGallery[0] || craftStill,
            })),
            reveal: 'fade-up',
          },
          {
            key: 'close',
            type: 'cta_band',
            visible: true,
            title: spec.closeTitle,
            body: spec.closeBody,
            ctaLabel: 'Shop the edition',
            ctaHref: shopHref,
            reveal: 'fade-up',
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
      announcement: 'Natural Dyed Indian is live',
      supportEmail: 'hello@yyekah.com',
    },
    update: {
      brandAccent: '#0A0A0A',
      brandBackground: '#FFFFFF',
      aboutBody:
        'Indian craft clothing — natural dye, embroidery, handloom. Limited editions for women and unisex.',
      announcement: 'Natural Dyed Indian is live',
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
    'models/',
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
  console.log('Seeding metaobjects…');
  const meta = await seedMetaobjects();
  console.log('Seeding attributes & size charts…');
  await seedAttributesAndCharts();

  const fileUrl: Record<string, string> = {};
  for (const file of ['models/asha.png', 'models/ravi.png']) {
    fileUrl[file] = await uploadLocal(s3, file, file);
  }

  console.log('Seeding badges & models…');
  const models = await seedBadgesAndModels(fileUrl);

  console.log('Seeding products…');
  const byPeriod = await seedProducts(
    s3,
    warehouses,
    fileUrl,
    models.badgeBySlug,
    meta,
  );

  console.log('Linking model references…');
  await seedProductModelLinks(models);

  console.log('Seeding collections…');
  await seedCollections(s3, byPeriod, fileUrl);

  console.log('Seeding content…');
  await seedContent();

  const counts = {
    NATURAL: byPeriod.NATURAL.length,
    LOOM: byPeriod.LOOM.length,
  };
  console.log(
    `Done. 2 LIVE magazines · products NATURAL=${counts.NATURAL} LOOM=${counts.LOOM} (total ${PRODUCTS.length}) · every variant in BLR-01 + DEL-01.`,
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
