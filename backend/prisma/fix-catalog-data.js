/**
 * Patch live catalog text encoding, category rename, and product images
 * without a full reseed.
 *
 * Usage (from backend/):
 *   node prisma/fix-catalog-data.js
 */
const { PrismaClient, CatalogOptionType, ProductStatus } = require('@prisma/client');
const fs = require('fs');
const path = require('path');

const prisma = new PrismaClient();

const manifestPath = path.join(__dirname, 'seed-media-manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

const CDN_PREFIX = 'https://d2efygl3g5pghj.cloudfront.net/products/';

function urlFor(file) {
  return manifest[file] || `${CDN_PREFIX}${file}`;
}

function fixText(value) {
  if (!value || typeof value !== 'string') return value;
  return value
    .replace(/â‚¹/g, '₹')
    .replace(/Â·/g, '·')
    .replace(/â€"/g, '—')
    .replace(/â€¦/g, '…')
    .replace(/â€™/g, "'")
    .replace(/â€˜/g, "'")
    .replace(/â€œ/g, '"')
    .replace(/â€\u009d/g, '"')
    .replace(/â†'/g, '→');
}

/** slug -> [front, side, detail] — each product gets a unique hero frame where possible */
const IMAGE_FIXES = {
  // Accessories — 4 published stoles/scarves, each with a distinct front
  'mustard-bandhani-stole': [
    'yyekah-m10-mustard-stole-worn.png',
    'yyekah-g-mustard-stole-side.png',
    'yyekah-g-mustard-stole-detail.png',
  ],
  'handloom-texture-scarf': [
    'yyekah-p11-texture-scarf.png',
    'yyekah-p11-texture-scarf.png',
    'yyekah-p11-texture-scarf.png',
  ],
  'indigo-loom-scarf': [
    'yyekah-p07-mustard-stole.png',
    'yyekah-g-mustard-stole-side.png',
    'yyekah-g-mustard-stole-detail.png',
  ],
  'selects-festive-stole': [
    'yyekah-p27-mustard-stole.png',
    'yyekah-g-mustard-stole-side.png',
    'yyekah-g-mustard-stole-detail.png',
  ],
  // Bottoms — unique flat / worn fronts
  'sand-linen-wide-trousers': [
    'yyekah-m11-sand-palazzo.png',
    'yyekah-g-sand-palazzo-side.png',
    'yyekah-g-sand-palazzo-detail.png',
  ],
  'sand-atelier-palazzo': [
    'yyekah-p16-linen-pants.png',
    'yyekah-g-sand-palazzo-side.png',
    'yyekah-g-sand-palazzo-detail.png',
  ],
  'ivory-whisper-culottes': [
    'yyekah-p28-sand-trousers.png',
    'yyekah-g-sand-palazzo-side.png',
    'yyekah-g-sand-palazzo-detail.png',
  ],
  'travel-terracotta-wrap-skirt': [
    'yyekah-p33-terracotta-wrap-skirt.png',
    'yyekah-g-wrap-skirt-side.png',
    'yyekah-g-wrap-skirt-detail.png',
  ],
  // Kurtas — split duplicate ivory hero
  'champagne-soft-kurta': [
    'yyekah-p13-madder-kurta.png',
    'yyekah-g-festive-kurta-side.png',
    'yyekah-g-festive-kurta-detail.png',
  ],
  // Dresses — unique fronts (category → Dresses)
  'cloud-mulmul-dress': [
    'yyekah-p15-mulmul-dress.png',
    'yyekah-g-champagne-dress-side.png',
    'yyekah-g-champagne-dress-detail.png',
  ],
  'madder-a-line-dress': [
    'yyekah-p03-rose-dress.png',
    'yyekah-g-rose-dress-side.png',
    'yyekah-g-rose-dress-detail.png',
  ],
  'olive-travel-shirt-dress': [
    'yyekah-p12-champagne-dress.png',
    'yyekah-g-champagne-dress-side.png',
    'yyekah-g-champagne-dress-detail.png',
  ],
  'eucalyptus-easy-tunic': [
    'yyekah-p26-olive-tunic.png',
    'yyekah-g-olive-tunic-side.png',
    'yyekah-g-olive-tunic-detail.png',
  ],
};

const UNPUBLISH_SLUGS = [
  'festive-madder-stole',
  'selects-champagne-dupatta',
  'sand-evening-wrap',
  'rust-travel-pants',
];

async function fixEncodingFields() {
  const announcement =
    'Free shipping on orders above ₹4,000 · Made slowly in India';

  await prisma.siteContent.updateMany({
    where: { key: 'announcement' },
    data: { value: announcement },
  });
  await prisma.storeSettings.updateMany({
    data: { announcement },
  });

  await prisma.coupon.updateMany({
    where: { code: 'SLOW10' },
    data: { label: '10% off above ₹2,999' },
  });
  await prisma.coupon.updateMany({
    where: { code: 'WELCOME500' },
    data: { label: '₹500 off above ₹4,999' },
  });

  const contentRows = await prisma.siteContent.findMany();
  for (const row of contentRows) {
    const next = fixText(row.value);
    if (next !== row.value) {
      await prisma.siteContent.update({
        where: { key: row.key },
        data: { value: next },
      });
    }
  }

  const products = await prisma.product.findMany({
    select: {
      id: true,
      description: true,
      measurementsJson: true,
    },
  });
  for (const p of products) {
    const description = fixText(p.description);
    const measurements = p.measurementsJson;
    let changed = description !== p.description;
    if (measurements && typeof measurements === 'object' && measurements.fitNote) {
      const fitNote = fixText(String(measurements.fitNote));
      if (fitNote !== measurements.fitNote) {
        measurements.fitNote = fitNote;
        changed = true;
      }
    }
    if (changed) {
      await prisma.product.update({
        where: { id: p.id },
        data: {
          description,
          measurementsJson: measurements,
        },
      });
    }
  }

  const presets = await prisma.sizeChartPreset.findMany();
  for (const preset of presets) {
    const name = fixText(preset.name);
    if (name !== preset.name) {
      await prisma.sizeChartPreset.update({
        where: { id: preset.id },
        data: { name },
      });
    }
  }

  console.log('Fixed encoding in CMS, coupons, products, presets.');
}

async function renameToDressesCategory() {
  await prisma.catalogOption.updateMany({
    where: { type: CatalogOptionType.CATEGORY, label: 'Kurta Dresses' },
    data: { label: 'Dresses' },
  });
  const n = await prisma.product.updateMany({
    where: { category: 'Kurta Dresses' },
    data: { category: 'Dresses' },
  });
  console.log(`Renamed Kurta Dresses → Dresses (${n.count} products).`);
}

async function unpublishDuplicateProducts() {
  for (const slug of UNPUBLISH_SLUGS) {
    const r = await prisma.product.updateMany({
      where: { slug },
      data: { status: ProductStatus.DRAFT },
    });
    if (r.count) console.log(`  unpublished: ${slug}`);
  }
}

async function fixProductImages() {
  for (const [slug, files] of Object.entries(IMAGE_FIXES)) {
    const product = await prisma.product.findUnique({
      where: { slug },
      include: { images: { orderBy: { sortOrder: 'asc' } } },
    });
    if (!product) {
      console.warn(`  skip missing slug: ${slug}`);
      continue;
    }
    const urls = files.map(urlFor);
    for (let i = 0; i < product.images.length; i++) {
      const img = product.images[i];
      const url = urls[i] || urls[0];
      if (img.url !== url) {
        await prisma.productImage.update({
          where: { id: img.id },
          data: { url },
        });
      }
    }
    // Ensure we always have 3 gallery slots when fewer rows exist
    if (product.images.length < urls.length) {
      for (let i = product.images.length; i < urls.length; i++) {
        await prisma.productImage.create({
          data: {
            productId: product.id,
            url: urls[i],
            sortOrder: i,
            alt: product.name,
          },
        });
      }
    }
    console.log(`  images updated: ${slug}`);
  }
}

async function fixAccessoryMeta() {
  await prisma.product.updateMany({
    where: { slug: 'indigo-loom-scarf' },
    data: {
      name: 'Mustard Loom Scarf',
      color: 'Spicy Mustard',
      collection: 'Everyday',
      shadesJson: [{ name: 'Spicy Mustard', hex: '#C9A227' }],
    },
  });
  console.log('  meta updated: indigo-loom-scarf → Mustard Loom Scarf');
}

async function fixBanners() {
  const heroSet = urlFor('yyekah-p23-sand-kurta-set.png') || urlFor('yyekah-site-hero.png');
  const loom = urlFor('yyekah-site-loom.png');
  const dye = urlFor('yyekah-site-dye.png');

  await prisma.banner.deleteMany();

  const banners = [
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
  ];

  await prisma.banner.createMany({ data: banners });
  for (const b of banners) {
    console.log(`  banner created: ${b.title}`);
  }
}

async function main() {
  await fixEncodingFields();
  await renameToDressesCategory();
  await unpublishDuplicateProducts();
  await fixProductImages();
  await fixAccessoryMeta();
  await fixBanners();
  console.log('Catalog patch complete.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
