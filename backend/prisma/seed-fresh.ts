/**
 * Full overlay: wipe commerce data, upload seed images to S3, seed 50 products + CMS.
 *
 * Usage (from backend/):
 *   npx ts-node --transpile-only prisma/seed-fresh.ts
 */
import {
  CatalogOptionType,
  CouponType,
  PrismaClient,
  ProductStatus,
  StaffRole,
  AttributeUiType,
} from '@prisma/client';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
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

const MEASURE_CM: Record<string, Record<string, string>> = {
  XS: { bust: '80', waist: '62', hip: '86', length: '92', shoulder: '34', sleeve: '56' },
  S: { bust: '84', waist: '66', hip: '90', length: '94', shoulder: '35', sleeve: '57' },
  M: { bust: '88', waist: '70', hip: '94', length: '96', shoulder: '37', sleeve: '58' },
  L: { bust: '94', waist: '76', hip: '100', length: '98', shoulder: '38', sleeve: '59' },
  XL: { bust: '100', waist: '82', hip: '106', length: '100', shoulder: '40', sleeve: '60' },
  XXL: { bust: '106', waist: '88', hip: '112', length: '102', shoulder: '41', sleeve: '61' },
};

type SeedProduct = {
  slug: string;
  name: string;
  description: string;
  category: string;
  collection: string;
  occasion: string;
  fabric: string;
  color: string;
  colorHex: string;
  isOriginal: boolean;
  badges: string[];
  priceInr: number;
  compareAtInr?: number;
  care: string;
  fitNote?: string;
  freeSize?: boolean;
  imageKeys: string[]; // local filenames in seed-media
  featuredRank?: number;
  attrs?: { key: string; values: string[] }[];
};

function publicUrl(key: string) {
  return CDN
    ? `https://${CDN}/${key}`
    : `https://${BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
}

async function wipeAll() {
  console.log('Wiping commerce data…');
  await prisma.orderStatusEvent.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.inventoryAdjustment.deleteMany();
  await prisma.customerNote.deleteMany();
  await prisma.otpChallenge.deleteMany();
  await prisma.address.deleteMany();
  await prisma.productAttributeValue.deleteMany();
  await prisma.productAttribute.deleteMany();
  await prisma.productImage.deleteMany();
  await prisma.productVariant.deleteMany();
  await prisma.product.deleteMany();
  await prisma.banner.deleteMany();
  await prisma.coupon.deleteMany();
  await prisma.siteContent.deleteMany();
  await prisma.processedWebhookEvent.deleteMany();
  await prisma.attributeOption.deleteMany();
  await prisma.attributeDefinition.deleteMany();
  await prisma.catalogOption.deleteMany();
  await prisma.measurementFieldDef.deleteMany();
  await prisma.sizeChartPreset.deleteMany();
  await prisma.user.deleteMany();
  console.log('Wipe complete.');
}

async function uploadFile(
  s3: S3Client,
  localName: string,
  key: string,
  contentType: string,
): Promise<string> {
  const localPath = path.join(MEDIA_DIR, localName);
  if (!fs.existsSync(localPath)) {
    throw new Error(`Missing seed media: ${localPath}`);
  }
  const body = fs.readFileSync(localPath);
  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
  return publicUrl(key);
}

async function uploadAllMedia(s3: S3Client) {
  const map: Record<string, string> = {};
  const files = fs.readdirSync(MEDIA_DIR).filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
  for (const file of files) {
    // Skip design mockups
    if (/yyekah-v2/.test(file)) continue;
    const folder = file.startsWith('yyekah-site')
      ? 'site'
      : file.startsWith('yyekah-p') || file.startsWith('yyekah-g-') || file.startsWith('yyekah-m')
        ? 'products'
        : 'brand';
    const key = `${folder}/${file.replace(/\s+/g, '-').toLowerCase()}`;
    const ct = file.endsWith('.png') ? 'image/png' : 'image/jpeg';
    console.log(`  upload ${key}`);
    map[file] = await uploadFile(s3, file, key, ct);
  }
  const manifestPath = path.join(__dirname, 'seed-media-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(map, null, 2));
  console.log(`Uploaded ${Object.keys(map).length} files → ${manifestPath}`);
  return map;
}

async function seedTaxonomy() {
  const opts: { type: CatalogOptionType; label: string; hex?: string; sortOrder: number }[] = [
    ...['Kurtas', 'Sets', 'Dresses', 'Tunics', 'Tops', 'Bottoms', 'Outerwear', 'Accessories', 'Sarees'].map(
      (label, i) => ({ type: CatalogOptionType.CATEGORY, label, sortOrder: i }),
    ),
    ...['Everyday', 'Indigo', 'Festive', 'Linen Atelier', 'Selects Edit', 'Travel Soft'].map(
      (label, i) => ({ type: CatalogOptionType.COLLECTION, label, sortOrder: i }),
    ),
    ...['Everyday', 'Work', 'Festive', 'Travel', 'Wedding'].map((label, i) => ({
      type: CatalogOptionType.OCCASION,
      label,
      sortOrder: i,
    })),
    ...[
      'Handloom Linen',
      'Khadi Cotton',
      'Organic Cotton',
      'Hand Block Cotton',
      'Silk Cotton',
      'Mulmul',
      'Handloom Cotton',
      'Cotton Voile',
    ].map((label, i) => ({ type: CatalogOptionType.FABRIC, label, sortOrder: i })),
    ...[
      { label: 'Warm Sand', hex: '#C4A484' },
      { label: 'Indigo', hex: '#1B2A4A' },
      { label: 'Dusty Rose', hex: '#C4A4A0' },
      { label: 'Olive', hex: '#6B7048' },
      { label: 'Ivory Whisper', hex: '#F7F2EB' },
      { label: 'Terracotta', hex: '#B05A3C' },
      { label: 'Spicy Mustard', hex: '#C9A227' },
      { label: 'Eucalyptus', hex: '#93AFA6' },
      { label: 'Milky Coffee', hex: '#947158' },
      { label: 'Roasted Peach', hex: '#D19287' },
      { label: 'Madder', hex: '#9E4638' },
      { label: 'Champagne Veil', hex: '#E9E2CC' },
      { label: 'Soft Grey', hex: '#A8A29E' },
      { label: 'Rust', hex: '#B05A3C' },
    ].map((c, i) => ({
      type: CatalogOptionType.COLOR,
      label: c.label,
      hex: c.hex,
      sortOrder: i,
    })),
    ...SIZES.map((label, i) => ({ type: CatalogOptionType.SIZE, label, sortOrder: i })),
    { type: CatalogOptionType.SIZE, label: 'Free Size', sortOrder: 100 },
    { type: CatalogOptionType.SIZE, label: 'One Size', sortOrder: 101 },
  ];
  for (const o of opts) {
    await prisma.catalogOption.create({ data: o });
  }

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
      options: ['Handloom', 'Hand block print', 'Natural dye', 'Hand embroidery', 'Bandhani'],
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

  await prisma.sizeChartPreset.create({
    data: {
      name: "Women's kurta — regular",
      unit: 'cm',
      valuesJson: MEASURE_CM,
    },
  });
}

function buildProducts(): SeedProduct[] {
  const care =
    'Gentle hand wash in cold water. Do not wring. Dry in shade. Natural dyes may soften with early wears. Store in muslin.';

  /**
   * Consistent PDP galleries: same garment across front / side / detail.
   * Side + detail were generated from the front hero as reference.
   */
  const look = {
    sandSet: {
      front: 'yyekah-p23-sand-kurta-set.png',
      side: 'yyekah-g-sand-set-side.png',
      detail: 'yyekah-g-sand-set-detail.png',
    },
    indigoCoord: {
      front: 'yyekah-p24-indigo-coord.png',
      side: 'yyekah-g-indigo-coord-side.png',
      detail: 'yyekah-g-indigo-coord-detail.png',
    },
    roseDress: {
      front: 'yyekah-p25-rose-block-dress.png',
      side: 'yyekah-g-rose-dress-side.png',
      detail: 'yyekah-g-rose-dress-detail.png',
    },
    oliveTunic: {
      front: 'yyekah-p26-olive-tunic.png',
      side: 'yyekah-g-olive-tunic-side.png',
      detail: 'yyekah-g-olive-tunic-detail.png',
    },
    ivorySet: {
      front: 'yyekah-p05-ivory-set.png',
      side: 'yyekah-g-ivory-set-side.png',
      detail: 'yyekah-g-ivory-set-detail.png',
    },
    terracottaJacket: {
      front: 'yyekah-p30-terracotta-jacket.png',
      side: 'yyekah-g-terracotta-jacket-side.png',
      detail: 'yyekah-g-terracotta-jacket-detail.png',
    },
    mustardStole: {
      front: 'yyekah-m10-mustard-stole-worn.png',
      side: 'yyekah-g-mustard-stole-side.png',
      detail: 'yyekah-g-mustard-stole-detail.png',
    },
    eucalyptusDress: {
      front: 'yyekah-m08-eucalyptus-dress.png',
      side: 'yyekah-g-eucalyptus-dress-side.png',
      detail: 'yyekah-g-eucalyptus-dress-detail.png',
    },
    coffeeKurta: {
      front: 'yyekah-p38-coffee-kurta.png',
      side: 'yyekah-g-coffee-kurta-side.png',
      detail: 'yyekah-g-coffee-kurta-detail.png',
    },
    peachTunic: {
      front: 'yyekah-m17-peach-tunic.png',
      side: 'yyekah-g-peach-tunic-side.png',
      detail: 'yyekah-g-peach-tunic-detail.png',
    },
    champagneDress: {
      front: 'yyekah-m14-champagne-dress-pose.png',
      side: 'yyekah-g-champagne-dress-side.png',
      detail: 'yyekah-g-champagne-dress-detail.png',
    },
    madderSet: {
      front: 'yyekah-m13-madder-set-pose.png',
      side: 'yyekah-g-madder-set-side.png',
      detail: 'yyekah-g-madder-set-detail.png',
    },
    sandPalazzo: {
      front: 'yyekah-m11-sand-palazzo.png',
      side: 'yyekah-g-sand-palazzo-side.png',
      detail: 'yyekah-g-sand-palazzo-detail.png',
    },
    ivoryShirt: {
      front: 'yyekah-p31-ivory-shirt.png',
      side: 'yyekah-g-ivory-shirt-side.png',
      detail: 'yyekah-g-ivory-shirt-detail.png',
    },
    indigoSaree: {
      front: 'yyekah-m09-indigo-saree-worn.png',
      side: 'yyekah-g-indigo-saree-side.png',
      detail: 'yyekah-g-indigo-saree-detail.png',
    },
    festiveKurta: {
      front: 'yyekah-p19-festive-kurta.png',
      side: 'yyekah-g-festive-kurta-side.png',
      detail: 'yyekah-g-festive-kurta-detail.png',
    },
    wrapSkirt: {
      front: 'yyekah-m15-wrap-skirt-worn.png',
      side: 'yyekah-g-wrap-skirt-side.png',
      detail: 'yyekah-g-wrap-skirt-detail.png',
    },
    greyCoord: {
      front: 'yyekah-p34-grey-coord.png',
      side: 'yyekah-g-grey-coord-side.png',
      detail: 'yyekah-g-grey-coord-detail.png',
    },
    rustKurta: {
      front: 'yyekah-p35-rust-block-kurta.png',
      side: 'yyekah-g-rust-kurta-side.png',
      detail: 'yyekah-g-rust-kurta-detail.png',
    },
    ivoryKurta: {
      front: 'yyekah-m01-ivory-kurta.png',
      side: 'yyekah-g-ivory-kurta-side.png',
      detail: 'yyekah-g-ivory-kurta-detail.png',
    },
    indigoShirt: {
      front: 'yyekah-m16-indigo-shirt.png',
      side: 'yyekah-g-indigo-shirt-side.png',
      detail: 'yyekah-g-indigo-shirt-detail.png',
    },
    oliveJacket: {
      front: 'yyekah-m06-olive-jacket.png',
      side: 'yyekah-g-olive-jacket-side.png',
      detail: 'yyekah-g-olive-jacket-detail.png',
    },
    peachDress: {
      front: 'yyekah-m04-peach-dress.png',
      side: 'yyekah-g-peach-dress-side.png',
      detail: 'yyekah-g-peach-dress-detail.png',
    },
    coffeeCoord: {
      front: 'yyekah-m05-coffee-coord.png',
      side: 'yyekah-g-coffee-coord-side.png',
      detail: 'yyekah-g-coffee-coord-detail.png',
    },
    roseKurta: {
      front: 'yyekah-m07-rose-kurta.png',
      side: 'yyekah-g-rose-kurta-side.png',
      detail: 'yyekah-g-rose-kurta-detail.png',
    },
    mustardKurta: {
      front: 'yyekah-m03-mustard-kurta.png',
      side: 'yyekah-g-mustard-kurta-side.png',
      detail: 'yyekah-g-mustard-kurta-detail.png',
    },
    greyTop: {
      front: 'yyekah-m12-grey-top.png',
      side: 'yyekah-g-grey-top-side.png',
      detail: 'yyekah-g-grey-top-detail.png',
    },
    madderSaree: {
      front: 'yyekah-m18-madder-saree-worn.png',
      side: 'yyekah-g-madder-saree-side.png',
      detail: 'yyekah-g-madder-saree-detail.png',
    },
    textureScarf: {
      front: 'yyekah-p11-texture-scarf.png',
      side: 'yyekah-p11-texture-scarf.png',
      detail: 'yyekah-p11-texture-scarf.png',
    },
    stoleFlat: {
      front: 'yyekah-p07-mustard-stole.png',
      side: 'yyekah-g-mustard-stole-side.png',
      detail: 'yyekah-g-mustard-stole-detail.png',
    },
    champagneStole: {
      front: 'yyekah-p27-mustard-stole.png',
      side: 'yyekah-g-mustard-stole-side.png',
      detail: 'yyekah-g-mustard-stole-detail.png',
    },
    eveningWrap: {
      front: 'yyekah-m15-wrap-skirt-worn.png',
      side: 'yyekah-g-wrap-skirt-side.png',
      detail: 'yyekah-g-wrap-skirt-detail.png',
    },
    madderStole: {
      front: 'yyekah-m10-mustard-stole-worn.png',
      side: 'yyekah-g-mustard-stole-side.png',
      detail: 'yyekah-g-mustard-stole-detail.png',
    },
    festiveStole: {
      front: 'yyekah-p27-mustard-stole.png',
      side: 'yyekah-g-mustard-stole-side.png',
      detail: 'yyekah-g-mustard-stole-detail.png',
    },
    sandTrousers: {
      front: 'yyekah-p28-sand-trousers.png',
      side: 'yyekah-g-sand-palazzo-side.png',
      detail: 'yyekah-g-sand-palazzo-detail.png',
    },
    linenPants: {
      front: 'yyekah-p16-linen-pants.png',
      side: 'yyekah-g-sand-palazzo-side.png',
      detail: 'yyekah-g-sand-palazzo-detail.png',
    },
    terracottaSkirt: {
      front: 'yyekah-p33-terracotta-wrap-skirt.png',
      side: 'yyekah-g-wrap-skirt-side.png',
      detail: 'yyekah-g-wrap-skirt-detail.png',
    },
    mulmulDress: {
      front: 'yyekah-p15-mulmul-dress.png',
      side: 'yyekah-g-champagne-dress-side.png',
      detail: 'yyekah-g-champagne-dress-detail.png',
    },
    roseDressFlat: {
      front: 'yyekah-p03-rose-dress.png',
      side: 'yyekah-g-rose-dress-side.png',
      detail: 'yyekah-g-rose-dress-detail.png',
    },
    champagneFlat: {
      front: 'yyekah-p12-champagne-dress.png',
      side: 'yyekah-g-champagne-dress-side.png',
      detail: 'yyekah-g-champagne-dress-detail.png',
    },
    sandKurta: {
      front: 'yyekah-p01-sand-kurta.png',
      side: 'yyekah-g-sand-set-side.png',
      detail: 'yyekah-g-sand-set-detail.png',
    },
    madderKurta: {
      front: 'yyekah-p13-madder-kurta.png',
      side: 'yyekah-g-festive-kurta-side.png',
      detail: 'yyekah-g-festive-kurta-detail.png',
    },
    sandWrapSkirt: {
      front: 'yyekah-p20-wrap-skirt.png',
      side: 'yyekah-g-wrap-skirt-side.png',
      detail: 'yyekah-g-wrap-skirt-detail.png',
    },
  } as const;

  type Look = (typeof look)[keyof typeof look];
  const g = (l: Look) => [l.front, l.side, l.detail];

  type Row = Omit<SeedProduct, 'slug' | 'description' | 'care'>;

  const rows: Row[] = [
    { name: 'Warm Sand Linen Kurta Set', category: 'Sets', collection: 'Linen Atelier', occasion: 'Everyday', fabric: 'Handloom Linen', color: 'Warm Sand', colorHex: '#C4A484', isOriginal: true, badges: ['NEW'], priceInr: 5499, compareAtInr: 6999, fitNote: 'Relaxed · model wears M', imageKeys: g(look.sandSet), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'neck', values: ['round'] }, { key: 'sleeve', values: ['full'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Indigo Khadi Co-ord', category: 'Sets', collection: 'Indigo', occasion: 'Work', fabric: 'Khadi Cotton', color: 'Indigo', colorHex: '#1B2A4A', isOriginal: true, badges: [], priceInr: 6299, compareAtInr: 7999, fitNote: 'Straight · model wears M', imageKeys: g(look.indigoCoord), attrs: [{ key: 'fit', values: ['straight'] }, { key: 'sleeve', values: ['full'] }, { key: 'technique', values: ['natural_dye', 'handloom'] }] },
    { name: 'Dusty Rose Block-Print Dress', category: 'Dresses', collection: 'Everyday', occasion: 'Everyday', fabric: 'Hand Block Cotton', color: 'Dusty Rose', colorHex: '#C4A4A0', isOriginal: true, badges: ['BESTSELLER'], priceInr: 4799, fitNote: 'A-line · model wears M', imageKeys: g(look.roseDress), attrs: [{ key: 'fit', values: ['a_line'] }, { key: 'sleeve', values: ['three_quarter'] }, { key: 'technique', values: ['hand_block_print', 'natural_dye'] }] },
    { name: 'Olive Hand-Embroidered Tunic', category: 'Tunics', collection: 'Everyday', occasion: 'Work', fabric: 'Organic Cotton', color: 'Olive', colorHex: '#6B7048', isOriginal: true, badges: [], priceInr: 3999, fitNote: 'Regular · model wears M', imageKeys: g(look.oliveTunic), attrs: [{ key: 'sleeve', values: ['three_quarter'] }, { key: 'neck', values: ['round'] }, { key: 'technique', values: ['hand_embroidery'] }] },
    { name: 'Ivory Whisper Co-ord Set', category: 'Sets', collection: 'Everyday', occasion: 'Everyday', fabric: 'Organic Cotton', color: 'Ivory Whisper', colorHex: '#F7F2EB', isOriginal: true, badges: ['NEW'], priceInr: 5199, fitNote: 'Relaxed · model wears M', imageKeys: g(look.ivorySet), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'neck', values: ['collar'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Terracotta Handloom Jacket', category: 'Outerwear', collection: 'Selects Edit', occasion: 'Travel', fabric: 'Handloom Cotton', color: 'Terracotta', colorHex: '#B05A3C', isOriginal: false, badges: ['HANDPICKED', 'LIMITED'], priceInr: 7499, compareAtInr: 8999, fitNote: 'Relaxed · model wears M', imageKeys: g(look.terracottaJacket), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'sleeve', values: ['full'] }, { key: 'technique', values: ['handloom', 'natural_dye'] }] },
    { name: 'Mustard Bandhani Stole', category: 'Accessories', collection: 'Festive', occasion: 'Festive', fabric: 'Silk Cotton', color: 'Spicy Mustard', colorHex: '#C9A227', isOriginal: true, badges: [], priceInr: 2299, freeSize: true, imageKeys: g(look.mustardStole), attrs: [{ key: 'technique', values: ['bandhani', 'natural_dye'] }] },
    { name: 'Sage Eucalyptus Shirt Dress', category: 'Dresses', collection: 'Everyday', occasion: 'Travel', fabric: 'Organic Cotton', color: 'Eucalyptus', colorHex: '#93AFA6', isOriginal: true, badges: [], priceInr: 4599, fitNote: 'Relaxed · model wears M', imageKeys: g(look.eucalyptusDress), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'sleeve', values: ['full'] }, { key: 'neck', values: ['collar'] }] },
    { name: 'Milky Coffee Work Kurta', category: 'Kurtas', collection: 'Everyday', occasion: 'Work', fabric: 'Organic Cotton', color: 'Milky Coffee', colorHex: '#947158', isOriginal: true, badges: [], priceInr: 3499, fitNote: 'Regular · model wears M', imageKeys: g(look.coffeeKurta), attrs: [{ key: 'neck', values: ['round'] }, { key: 'sleeve', values: ['three_quarter'] }, { key: 'fit', values: ['regular'] }] },
    { name: 'Roasted Peach Easy Tunic', category: 'Tunics', collection: 'Everyday', occasion: 'Everyday', fabric: 'Organic Cotton', color: 'Roasted Peach', colorHex: '#D19287', isOriginal: true, badges: ['NEW'], priceInr: 3799, fitNote: 'Relaxed · model wears M', imageKeys: g(look.peachTunic), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'sleeve', values: ['three_quarter'] }, { key: 'neck', values: ['v_neck'] }] },
    { name: 'Handloom Texture Scarf', category: 'Accessories', collection: 'Linen Atelier', occasion: 'Everyday', fabric: 'Handloom Cotton', color: 'Warm Sand', colorHex: '#C4A484', isOriginal: true, badges: [], priceInr: 1899, freeSize: true, imageKeys: g(look.textureScarf), attrs: [{ key: 'technique', values: ['handloom'] }] },
    { name: 'Champagne Veil Summer Dress', category: 'Dresses', collection: 'Everyday', occasion: 'Everyday', fabric: 'Mulmul', color: 'Champagne Veil', colorHex: '#E9E2CC', isOriginal: true, badges: ['BESTSELLER'], priceInr: 4299, compareAtInr: 5499, fitNote: 'A-line · model wears M', imageKeys: g(look.champagneDress), attrs: [{ key: 'fit', values: ['a_line'] }, { key: 'sleeve', values: ['sleeveless'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Madder Root Festive Set', category: 'Sets', collection: 'Festive', occasion: 'Festive', fabric: 'Handloom Cotton', color: 'Madder', colorHex: '#9E4638', isOriginal: true, badges: ['LIMITED'], priceInr: 6899, fitNote: 'Regular · model wears M', imageKeys: g(look.madderSet), attrs: [{ key: 'technique', values: ['natural_dye', 'hand_embroidery', 'handloom'] }, { key: 'neck', values: ['round'] }, { key: 'sleeve', values: ['full'] }] },
    { name: 'Midnight Indigo Co-ord', category: 'Sets', collection: 'Indigo', occasion: 'Work', fabric: 'Khadi Cotton', color: 'Indigo', colorHex: '#1B2A4A', isOriginal: true, badges: [], priceInr: 5999, fitNote: 'Straight · model wears M', imageKeys: g(look.indigoCoord), attrs: [{ key: 'fit', values: ['straight'] }, { key: 'technique', values: ['natural_dye'] }, { key: 'sleeve', values: ['full'] }] },
    { name: 'Cloud Mulmul Dress', category: 'Dresses', collection: 'Everyday', occasion: 'Everyday', fabric: 'Mulmul', color: 'Ivory Whisper', colorHex: '#F7F2EB', isOriginal: true, badges: [], priceInr: 4499, fitNote: 'A-line · model wears M', imageKeys: g(look.mulmulDress), attrs: [{ key: 'fit', values: ['a_line'] }, { key: 'sleeve', values: ['three_quarter'] }] },
    { name: 'Sand Linen Wide Trousers', category: 'Bottoms', collection: 'Linen Atelier', occasion: 'Everyday', fabric: 'Handloom Linen', color: 'Warm Sand', colorHex: '#C4A484', isOriginal: true, badges: [], priceInr: 3299, fitNote: 'Relaxed · model wears M', imageKeys: g(look.sandPalazzo), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Ivory Button Top', category: 'Tops', collection: 'Everyday', occasion: 'Work', fabric: 'Organic Cotton', color: 'Ivory Whisper', colorHex: '#F7F2EB', isOriginal: true, badges: [], priceInr: 2899, fitNote: 'Regular · model wears M', imageKeys: g(look.ivoryShirt), attrs: [{ key: 'neck', values: ['collar'] }, { key: 'sleeve', values: ['short'] }, { key: 'fit', values: ['regular'] }] },
    { name: 'Selects Indigo Silk-Cotton Saree', category: 'Sarees', collection: 'Selects Edit', occasion: 'Wedding', fabric: 'Silk Cotton', color: 'Indigo', colorHex: '#1B2A4A', isOriginal: false, badges: ['HANDPICKED'], priceInr: 8999, compareAtInr: 10999, freeSize: true, imageKeys: g(look.indigoSaree), attrs: [{ key: 'technique', values: ['handloom'] }] },
    { name: 'Festive Olive Thread Kurta', category: 'Kurtas', collection: 'Festive', occasion: 'Festive', fabric: 'Handloom Cotton', color: 'Olive', colorHex: '#6B7048', isOriginal: true, badges: ['NEW'], priceInr: 7199, fitNote: 'Regular · model wears M', imageKeys: g(look.festiveKurta), attrs: [{ key: 'technique', values: ['hand_embroidery', 'handloom'] }, { key: 'sleeve', values: ['full'] }, { key: 'neck', values: ['round'] }] },
    { name: 'Travel Terracotta Wrap Skirt', category: 'Bottoms', collection: 'Travel Soft', occasion: 'Travel', fabric: 'Khadi Cotton', color: 'Terracotta', colorHex: '#B05A3C', isOriginal: true, badges: [], priceInr: 3599, fitNote: 'A-line · model wears M', imageKeys: g(look.terracottaSkirt), attrs: [{ key: 'fit', values: ['a_line'] }, { key: 'technique', values: ['hand_block_print'] }] },
    { name: 'Soft Grey Lounge Co-ord', category: 'Sets', collection: 'Everyday', occasion: 'Everyday', fabric: 'Handloom Cotton', color: 'Soft Grey', colorHex: '#A8A29E', isOriginal: true, badges: [], priceInr: 4899, fitNote: 'Relaxed · model wears M', imageKeys: g(look.greyCoord), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'sleeve', values: ['full'] }] },
    { name: 'Rust Block Long Kurta', category: 'Kurtas', collection: 'Everyday', occasion: 'Everyday', fabric: 'Hand Block Cotton', color: 'Rust', colorHex: '#B05A3C', isOriginal: true, badges: ['BESTSELLER'], priceInr: 5299, fitNote: 'Straight · model wears M', imageKeys: g(look.rustKurta), attrs: [{ key: 'technique', values: ['hand_block_print'] }, { key: 'sleeve', values: ['full'] }, { key: 'fit', values: ['straight'] }] },
    { name: 'Quiet Ivory Kurta', category: 'Kurtas', collection: 'Everyday', occasion: 'Everyday', fabric: 'Organic Cotton', color: 'Ivory Whisper', colorHex: '#F7F2EB', isOriginal: true, badges: [], priceInr: 4199, fitNote: 'Relaxed · model wears M', imageKeys: g(look.ivoryKurta), attrs: [{ key: 'neck', values: ['round'] }, { key: 'fit', values: ['relaxed'] }, { key: 'sleeve', values: ['three_quarter'] }] },
    { name: 'Indigo Travel Shirt', category: 'Tops', collection: 'Indigo', occasion: 'Travel', fabric: 'Khadi Cotton', color: 'Indigo', colorHex: '#1B2A4A', isOriginal: true, badges: ['NEW'], priceInr: 3099, fitNote: 'Regular · model wears M', imageKeys: g(look.indigoShirt), attrs: [{ key: 'neck', values: ['collar'] }, { key: 'sleeve', values: ['short'] }, { key: 'technique', values: ['natural_dye'] }] },
    { name: 'Sand Atelier Palazzo', category: 'Bottoms', collection: 'Linen Atelier', occasion: 'Everyday', fabric: 'Handloom Linen', color: 'Warm Sand', colorHex: '#C4A484', isOriginal: true, badges: [], priceInr: 3399, fitNote: 'Relaxed · model wears M', imageKeys: g(look.linenPants), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Selects Olive Overshirt', category: 'Outerwear', collection: 'Selects Edit', occasion: 'Work', fabric: 'Handloom Cotton', color: 'Olive', colorHex: '#6B7048', isOriginal: false, badges: ['HANDPICKED'], priceInr: 5699, fitNote: 'Relaxed · model wears M', imageKeys: g(look.oliveJacket), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'sleeve', values: ['full'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Peach Morning Dress', category: 'Dresses', collection: 'Everyday', occasion: 'Everyday', fabric: 'Mulmul', color: 'Roasted Peach', colorHex: '#D19287', isOriginal: true, badges: [], priceInr: 4399, fitNote: 'A-line · model wears M', imageKeys: g(look.peachDress), attrs: [{ key: 'fit', values: ['a_line'] }, { key: 'sleeve', values: ['three_quarter'] }] },
    { name: 'Sand Everyday Kurta', category: 'Kurtas', collection: 'Everyday', occasion: 'Everyday', fabric: 'Handloom Cotton', color: 'Warm Sand', colorHex: '#C4A484', isOriginal: true, badges: [], priceInr: 3799, fitNote: 'Regular · model wears M', imageKeys: g(look.sandKurta), attrs: [{ key: 'neck', values: ['round'] }, { key: 'sleeve', values: ['three_quarter'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Workday Coffee Co-ord', category: 'Sets', collection: 'Everyday', occasion: 'Work', fabric: 'Organic Cotton', color: 'Milky Coffee', colorHex: '#947158', isOriginal: true, badges: [], priceInr: 5599, fitNote: 'Straight · model wears M', imageKeys: g(look.coffeeCoord), attrs: [{ key: 'fit', values: ['straight'] }, { key: 'sleeve', values: ['full'] }] },
    { name: 'Eucalyptus Easy Tunic', category: 'Tunics', collection: 'Travel Soft', occasion: 'Travel', fabric: 'Organic Cotton', color: 'Eucalyptus', colorHex: '#93AFA6', isOriginal: true, badges: [], priceInr: 3699, fitNote: 'Relaxed · model wears M', imageKeys: g(look.oliveTunic), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'sleeve', values: ['three_quarter'] }] },
    { name: 'Madder Block Kurta', category: 'Kurtas', collection: 'Festive', occasion: 'Festive', fabric: 'Handloom Cotton', color: 'Madder', colorHex: '#9E4638', isOriginal: true, badges: ['LIMITED'], priceInr: 4899, fitNote: 'Regular · model wears M', imageKeys: g(look.madderKurta), attrs: [{ key: 'technique', values: ['hand_block_print', 'natural_dye'] }, { key: 'sleeve', values: ['full'] }] },
    { name: 'Block Print Everyday Kurta', category: 'Kurtas', collection: 'Everyday', occasion: 'Everyday', fabric: 'Hand Block Cotton', color: 'Dusty Rose', colorHex: '#C4A4A0', isOriginal: true, badges: [], priceInr: 4999, fitNote: 'Regular · model wears M', imageKeys: g(look.roseKurta), attrs: [{ key: 'technique', values: ['hand_block_print'] }, { key: 'neck', values: ['round'] }] },
    { name: 'Mustard Loom Scarf', category: 'Accessories', collection: 'Everyday', occasion: 'Everyday', fabric: 'Handloom Cotton', color: 'Spicy Mustard', colorHex: '#C9A227', isOriginal: true, badges: [], priceInr: 1999, freeSize: true, imageKeys: g(look.stoleFlat), attrs: [{ key: 'technique', values: ['handloom', 'natural_dye'] }] },
    { name: 'Soft Grey Work Top', category: 'Tops', collection: 'Everyday', occasion: 'Work', fabric: 'Organic Cotton', color: 'Soft Grey', colorHex: '#A8A29E', isOriginal: true, badges: [], priceInr: 2699, fitNote: 'Regular · model wears M', imageKeys: g(look.greyTop), attrs: [{ key: 'neck', values: ['boat'] }, { key: 'sleeve', values: ['short'] }] },
    { name: 'Selects Wedding Madder Saree', category: 'Sarees', collection: 'Selects Edit', occasion: 'Wedding', fabric: 'Silk Cotton', color: 'Madder', colorHex: '#9E4638', isOriginal: false, badges: ['HANDPICKED', 'LIMITED'], priceInr: 11999, compareAtInr: 13999, freeSize: true, imageKeys: g(look.madderSaree), attrs: [{ key: 'technique', values: ['handloom', 'natural_dye'] }] },
    { name: 'Mustard Khadi Kurta', category: 'Kurtas', collection: 'Everyday', occasion: 'Work', fabric: 'Khadi Cotton', color: 'Spicy Mustard', colorHex: '#C9A227', isOriginal: true, badges: [], priceInr: 3899, fitNote: 'Regular · model wears M', imageKeys: g(look.mustardKurta), attrs: [{ key: 'neck', values: ['round'] }, { key: 'sleeve', values: ['three_quarter'] }, { key: 'technique', values: ['natural_dye'] }] },
    { name: 'Ivory Whisper Culottes', category: 'Bottoms', collection: 'Everyday', occasion: 'Everyday', fabric: 'Organic Cotton', color: 'Ivory Whisper', colorHex: '#F7F2EB', isOriginal: true, badges: [], priceInr: 3199, fitNote: 'Relaxed · model wears M', imageKeys: g(look.sandTrousers), attrs: [{ key: 'fit', values: ['relaxed'] }] },
    { name: 'Rose Atelier Co-ord', category: 'Sets', collection: 'Linen Atelier', occasion: 'Everyday', fabric: 'Handloom Linen', color: 'Dusty Rose', colorHex: '#C4A4A0', isOriginal: true, badges: ['BESTSELLER'], priceInr: 6499, fitNote: 'Relaxed · model wears M', imageKeys: g(look.roseDress), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Olive Travel Shirt Dress', category: 'Dresses', collection: 'Travel Soft', occasion: 'Travel', fabric: 'Handloom Cotton', color: 'Olive', colorHex: '#6B7048', isOriginal: true, badges: [], priceInr: 4699, fitNote: 'Straight · model wears M', imageKeys: g(look.champagneFlat), attrs: [{ key: 'fit', values: ['straight'] }, { key: 'neck', values: ['collar'] }, { key: 'sleeve', values: ['full'] }] },
    { name: 'Indigo Select Jacket', category: 'Outerwear', collection: 'Selects Edit', occasion: 'Festive', fabric: 'Khadi Cotton', color: 'Indigo', colorHex: '#1B2A4A', isOriginal: false, badges: ['HANDPICKED'], priceInr: 8299, fitNote: 'Relaxed · model wears M', imageKeys: g(look.oliveJacket), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'technique', values: ['natural_dye'] }] },
    { name: 'Terracotta Linen Field Jacket', category: 'Outerwear', collection: 'Linen Atelier', occasion: 'Travel', fabric: 'Handloom Linen', color: 'Terracotta', colorHex: '#B05A3C', isOriginal: true, badges: ['NEW'], priceInr: 7899, compareAtInr: 9200, fitNote: 'Relaxed · model wears M', imageKeys: g(look.terracottaJacket), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Coffee Straight Tunic', category: 'Tunics', collection: 'Everyday', occasion: 'Work', fabric: 'Organic Cotton', color: 'Milky Coffee', colorHex: '#947158', isOriginal: true, badges: [], priceInr: 3499, fitNote: 'Straight · model wears M', imageKeys: g(look.coffeeKurta), attrs: [{ key: 'fit', values: ['straight'] }, { key: 'sleeve', values: ['three_quarter'] }] },
    { name: 'Grey Loom Co-ord', category: 'Sets', collection: 'Everyday', occasion: 'Everyday', fabric: 'Handloom Cotton', color: 'Soft Grey', colorHex: '#A8A29E', isOriginal: true, badges: ['NEW'], priceInr: 5099, fitNote: 'Relaxed · model wears M', imageKeys: g(look.greyCoord), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Peach Block Tunic', category: 'Tunics', collection: 'Everyday', occasion: 'Everyday', fabric: 'Hand Block Cotton', color: 'Roasted Peach', colorHex: '#D19287', isOriginal: true, badges: [], priceInr: 4099, fitNote: 'Regular · model wears M', imageKeys: g(look.peachTunic), attrs: [{ key: 'technique', values: ['hand_block_print'] }, { key: 'neck', values: ['v_neck'] }] },
    { name: 'Champagne Soft Kurta', category: 'Kurtas', collection: 'Everyday', occasion: 'Everyday', fabric: 'Mulmul', color: 'Champagne Veil', colorHex: '#E9E2CC', isOriginal: true, badges: [], priceInr: 4599, fitNote: 'Relaxed · model wears M', imageKeys: g(look.madderKurta), attrs: [{ key: 'fit', values: ['relaxed'] }, { key: 'sleeve', values: ['full'] }] },
    { name: 'Sand Wrap Skirt', category: 'Bottoms', collection: 'Travel Soft', occasion: 'Travel', fabric: 'Khadi Cotton', color: 'Warm Sand', colorHex: '#C4A484', isOriginal: true, badges: [], priceInr: 3299, fitNote: 'A-line · model wears M', imageKeys: g(look.sandWrapSkirt), attrs: [{ key: 'fit', values: ['a_line'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Selects Festive Stole', category: 'Accessories', collection: 'Selects Edit', occasion: 'Festive', fabric: 'Silk Cotton', color: 'Spicy Mustard', colorHex: '#C9A227', isOriginal: false, badges: ['HANDPICKED'], priceInr: 2599, freeSize: true, imageKeys: g(look.festiveStole), attrs: [{ key: 'technique', values: ['bandhani'] }] },
    { name: 'Ivory Linen Shirt', category: 'Tops', collection: 'Linen Atelier', occasion: 'Work', fabric: 'Handloom Linen', color: 'Ivory Whisper', colorHex: '#F7F2EB', isOriginal: true, badges: [], priceInr: 3799, fitNote: 'Regular · model wears M', imageKeys: g(look.ivoryShirt), attrs: [{ key: 'neck', values: ['collar'] }, { key: 'technique', values: ['handloom'] }] },
    { name: 'Madder A-line Dress', category: 'Dresses', collection: 'Festive', occasion: 'Festive', fabric: 'Handloom Cotton', color: 'Madder', colorHex: '#9E4638', isOriginal: true, badges: ['LIMITED'], priceInr: 5899, fitNote: 'A-line · model wears M', imageKeys: g(look.roseDressFlat), attrs: [{ key: 'fit', values: ['a_line'] }, { key: 'technique', values: ['handloom', 'natural_dye'] }] },
  ];
  if (rows.length !== 50) {
    throw new Error(`Expected 50 product rows, got ${rows.length}`);
  }

  return rows.map((row, i) => ({
    ...row,
    slug: slugify(row.name),
    description: story(row.name, row.fabric, row.color, row.isOriginal),
    care,
    featuredRank: i < 8 ? 100 - i : 0,
  }));
}


function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function story(name: string, fabric: string, color: string, original: boolean) {
  const line = original
    ? 'An Original — designed slowly in our atelier.'
    : 'A Select — curated for lasting wear, not a season.';
  return `${name}. ${fabric} in ${color}. ${line} Made for modern lives that still honour craft — buy less, choose better, wear longer.`;
}

async function seedProducts(urlMap: Record<string, string>) {
  const defs = await prisma.attributeDefinition.findMany();
  const defByKey = Object.fromEntries(defs.map((d) => [d.key, d]));
  const products = buildProducts();
  const createdIds: string[] = [];

  for (const p of products) {
    const images = p.imageKeys
      .map((k, i) => {
        const url = urlMap[k];
        if (!url) throw new Error(`No uploaded URL for ${k}`);
        return { url, alt: p.name, sortOrder: i };
      });

    const variants = p.freeSize
      ? [{ sku: `${p.slug}-OS`.slice(0, 40).toUpperCase(), size: 'One Size', onHand: 18 }]
      : SIZES.map((size, i) => ({
          sku: `${p.slug}-${size}`.replace(/-/g, '').slice(0, 36).toUpperCase(),
          size,
          onHand: 3 + ((i * 2) % 7),
        }));

    const product = await prisma.product.create({
      data: {
        slug: p.slug,
        name: p.name,
        description: p.description,
        category: p.category,
        collection: p.collection,
        occasion: p.occasion,
        fabric: p.fabric,
        color: p.color,
        badges: p.badges,
        badge: null,
        care: p.care,
        isOriginal: p.isOriginal,
        status: ProductStatus.PUBLISHED,
        pricePaise: p.priceInr * 100,
        compareAtPaise: p.compareAtInr ? p.compareAtInr * 100 : null,
        featuredRank: p.featuredRank ?? 0,
        rating: 4.3 + (createdIds.length % 7) * 0.1,
        reviewCount: 20 + createdIds.length * 3,
        shadesJson: [{ name: p.color, hex: p.colorHex }],
        measurementsJson: p.freeSize
          ? { unit: 'cm', kind: 'garment', bySize: {} }
          : {
              unit: 'cm',
              kind: 'garment',
              presetName: "Women's kurta — regular",
              fitNote: p.fitNote || 'Garment measurements · model wears M',
              bySize: MEASURE_CM,
            },
        images: { create: images },
        variants: { create: variants },
      },
    });
    createdIds.push(product.id);

    for (const a of p.attrs || []) {
      const def = defByKey[a.key];
      if (!def) continue;
      const attr = await prisma.productAttribute.create({
        data: {
          productId: product.id,
          definitionId: def.id,
          valuesJson: a.values,
        },
      });
      for (const v of a.values) {
        await prisma.productAttributeValue.create({
          data: {
            productId: product.id,
            attributeId: attr.id,
            definitionId: def.id,
            value: v,
          },
        });
      }
    }
  }

  // Cross-link “Complete the look” (kurta / set → bottoms + accessories)
  const all = await prisma.product.findMany({
    select: { id: true, slug: true, category: true, name: true },
  });
  const bottoms = all.filter((p) => /bottoms|trousers|palazzo|skirt/i.test(`${p.category} ${p.name} ${p.slug}`));
  const accessories = all.filter((p) =>
    /accessories|stole|scarf/i.test(`${p.category} ${p.name} ${p.slug}`),
  );
  const hosts = all.filter((p) =>
    /kurtas|sets|tunics|dresses|tops/i.test(p.category),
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

  return createdIds;
}

async function seedContent(urlMap: Record<string, string>, productIds: string[]) {
  const heroSet =
    urlMap['yyekah-p23-sand-kurta-set.png'] || urlMap['yyekah-site-hero.png'];
  const hero = urlMap['yyekah-site-hero.png'] || urlMap['yyekah-site-hero-brand.png'];
  const heroAlt = urlMap['yyekah-site-loom.png'] || urlMap['yyekah-site-hero-alt.png'];
  const loom = urlMap['yyekah-site-loom.png'];
  const block = urlMap['yyekah-site-blockprint.png'];
  const dye = urlMap['yyekah-site-dye.png'];
  const emb = urlMap['yyekah-site-embroidery.png'];
  const nature = urlMap['yyekah-site-nature.png'];

  await prisma.banner.createMany({
    data: [
      {
        title: 'Wear the quiet of natural linen.',
        subtitle: 'Originals we design. Selects we curate. Made slowly in India.',
        imageUrl: heroSet,
        ctaLabel: 'Shop the edit',
        ctaHref: '/shop',
        sortOrder: 0,
        active: true,
      },
      {
        title: 'Threads of tradition, woven for today.',
        subtitle:
          'Hand block printing, natural dyeing, hand embroidery, and weaving.',
        imageUrl: loom,
        ctaLabel: 'Our craft',
        ctaHref: '/craft',
        sortOrder: 1,
        active: true,
      },
      {
        title: 'Colour from the earth, gentle on you.',
        subtitle: 'Buy less. Choose better. Wear longer.',
        imageUrl: dye,
        ctaLabel: 'Shop Originals',
        ctaHref: '/originals',
        sortOrder: 2,
        active: true,
      },
    ],
  });

  const homeFeatured = productIds.slice(0, 8);
  const handpicked = productIds.filter((_, i) => i % 3 === 1).slice(0, 12);

  const content: Record<string, string> = {
    announcement: 'Free shipping on orders above ₹4,000 · Made slowly in India',
    home_hero_image: hero,
    home_hero_image_2: heroAlt,
    craft_hero_image: loom,
    craft_block_image: block,
    craft_dye_image: dye,
    craft_embroidery_image: emb,
    journal_hero_image: nature,
    originals_hero_image: urlMap['yyekah-p23-sand-kurta-set.png'] || hero,
    handpicked_hero_image: urlMap['yyekah-p30-terracotta-jacket.png'] || hero,
    handpicked_intro:
      'Selects - pieces we pick for lasting value. Timeless clothing, not trend-driven fashion.',
    craft_intro:
      'Unique meaning. Buy less, choose better, wear longer. Hand block printing, natural dyeing, hand embroidery, weaving.',
    merch_home_featured: JSON.stringify(homeFeatured),
    merch_handpicked: JSON.stringify(handpicked),
  };

  for (const [key, value] of Object.entries(content)) {
    await prisma.siteContent.upsert({
      where: { key },
      create: { key, value },
      update: { value },
    });
  }

  await prisma.storeSettings.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      supportEmail: 'hello@yyekah.com',
      supportPhone: '',
      announcement: content.announcement,
      freeShippingMinPaise: 100000,
      flatShippingPaise: 9900,
      defaultCourier: 'Delhivery',
    },
    update: {
      supportEmail: 'hello@yyekah.com',
      announcement: content.announcement,
      freeShippingMinPaise: 100000,
    },
  });

  await prisma.coupon.createMany({
    data: [
      {
        code: 'SLOW10',
        label: '10% off above ₹2,999',
        type: CouponType.PERCENT,
        value: 10,
        minSubtotalPaise: 299900,
        active: true,
      },
      {
        code: 'WELCOME500',
        label: '₹500 off above ₹4,999',
        type: CouponType.FIXED,
        value: 50000,
        minSubtotalPaise: 499900,
        active: true,
      },
    ],
  });
}

async function main() {
  if (!BUCKET) throw new Error('MEDIA_BUCKET missing in .env');
  if (!fs.existsSync(MEDIA_DIR)) {
    throw new Error(`seed-media folder missing: ${MEDIA_DIR}`);
  }

  const s3 = new S3Client({ region: REGION });

  await wipeAll();

  await prisma.user.create({
    data: {
      cognitoSub: 'local-owner',
      email: 'owner@yyekah.local',
      name: 'YYEKAH Owner',
      role: StaffRole.OWNER,
    },
  });

  console.log('Uploading media to S3…');
  const urlMap = await uploadAllMedia(s3);

  console.log('Seeding taxonomy…');
  await seedTaxonomy();

  console.log('Seeding 50 products…');
  const ids = await seedProducts(urlMap);

  console.log('Seeding content & banners…');
  await seedContent(urlMap, ids);

  // Write storefront-friendly asset map
  const storefrontMap = {
    hero: urlMap['yyekah-site-hero-brand.png'] || urlMap['yyekah-site-hero.png'],
    heroAlt: urlMap['yyekah-site-craft-brand.png'] || urlMap['yyekah-site-hero-alt.png'],
    loom: urlMap['yyekah-site-loom.png'],
    blockPrint: urlMap['yyekah-site-blockprint.png'],
    dyeing: urlMap['yyekah-site-dye.png'],
    embroidery: urlMap['yyekah-site-embroidery.png'],
    calmNature: urlMap['yyekah-site-nature.png'],
    linenSet: urlMap['yyekah-p23-sand-kurta-set.png'],
    indigo: urlMap['yyekah-p24-indigo-coord.png'],
    dress: urlMap['yyekah-p25-rose-block-dress.png'],
    cottonTop: urlMap['yyekah-p26-olive-tunic.png'],
    whiteShirt: urlMap['yyekah-p05-ivory-set.png'],
    beigeCoat: urlMap['yyekah-p30-terracotta-jacket.png'],
    scarf: urlMap['yyekah-p27-mustard-stole.png'],
    earthDress: urlMap['yyekah-p08-sage-dress.png'],
    kurta: urlMap['yyekah-p38-coffee-kurta.png'],
    texture: urlMap['yyekah-p11-texture-scarf.png'],
    saree2: urlMap['yyekah-p29-indigo-saree.png'],
    fusion: urlMap['yyekah-p14-navy-coord.png'],
    linenLine: urlMap['yyekah-site-craft-brand.png'] || urlMap['yyekah-site-hero-alt.png'],
    softPortrait: urlMap['yyekah-p05-ivory-set.png'],
    weavingHands: urlMap['yyekah-site-loom.png'],
    weaving: urlMap['yyekah-site-loom.png'],
    thread: urlMap['yyekah-site-embroidery.png'],
    heroPalace: urlMap['yyekah-site-hero-brand.png'] || urlMap['yyekah-site-hero.png'],
    palaceArch: urlMap['yyekah-site-nature.png'],
    creamKnit: urlMap['yyekah-p34-grey-coord.png'],
    ceramics: urlMap['yyekah-site-blockprint.png'],
    anarkali: urlMap['yyekah-p32-madder-festive-set.png'],
    saree1: urlMap['yyekah-p29-indigo-saree.png'],
    lehenga: urlMap['yyekah-p19-festive-kurta.png'],
    jewelry: urlMap['yyekah-p27-mustard-stole.png'],
    diwali: urlMap['yyekah-site-dye.png'],
    diwaliAlt: urlMap['yyekah-site-nature.png'],
    interiorCraft: urlMap['yyekah-site-embroidery.png'],
    artisanHands: urlMap['yyekah-site-embroidery.png'],
    block: urlMap['yyekah-site-blockprint.png'],
    zari: urlMap['yyekah-site-embroidery.png'],
    portrait: urlMap['yyekah-p05-ivory-set.png'],
    model1: urlMap['yyekah-site-hero-brand.png'] || urlMap['yyekah-site-hero.png'],
    map: urlMap['yyekah-site-nature.png'],
    shoes: urlMap['yyekah-p28-sand-trousers.png'],
    earrings: urlMap['yyekah-p27-mustard-stole.png'],
  };

  const outStorefront = path.join(
    __dirname,
    '../../storefront-ui/lib/seed-asset-urls.json',
  );
  fs.writeFileSync(outStorefront, JSON.stringify(storefrontMap, null, 2));
  console.log(`Wrote ${outStorefront}`);
  console.log(`Done. ${ids.length} products published.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
