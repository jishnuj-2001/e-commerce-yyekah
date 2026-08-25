import { PrismaClient, ProductStatus, StaffRole } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.product.count();
  if (existing > 0) {
    console.log(`Seed skipped: ${existing} products already exist`);
    return;
  }

  await prisma.user.upsert({
    where: { cognitoSub: 'local-owner' },
    update: {},
    create: {
      cognitoSub: 'local-owner',
      email: 'owner@yyekah.local',
      name: 'YYEKAH Owner',
      role: StaffRole.OWNER,
    },
  });

  const product = await prisma.product.create({
    data: {
      slug: 'warm-sand-linen-kurta-set',
      name: 'Warm Sand Linen Kurta Set',
      description:
        'A breathable handloom linen kurta and palazzo in warm sand. Soft natural dye, relaxed contemporary cut.',
      category: 'Kurta Sets',
      fabric: 'Handloom Linen',
      color: 'Warm Sand',
      artisan: 'Kutch weave collective',
      origin: 'Kutch',
      badge: 'ORIGINAL',
      isOriginal: true,
      status: ProductStatus.PUBLISHED,
      pricePaise: 549900,
      compareAtPaise: 699900,
      rating: 4.8,
      reviewCount: 312,
      shadesJson: [
        { name: 'Warm Sand', hex: '#C4A484' },
        { name: 'Ivory Whisper', hex: '#F7F2EB' },
        { name: 'Olive', hex: '#6B7048' },
      ],
      images: {
        create: [
          {
            url: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1000&q=80',
            sortOrder: 0,
          },
          {
            url: 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=1000&q=80',
            sortOrder: 1,
          },
        ],
      },
      variants: {
        create: [
          { sku: 'WS-KURTA-XS', size: 'XS', onHand: 5 },
          { sku: 'WS-KURTA-S', size: 'S', onHand: 8 },
          { sku: 'WS-KURTA-M', size: 'M', onHand: 10 },
          { sku: 'WS-KURTA-L', size: 'L', onHand: 6 },
          { sku: 'WS-KURTA-XL', size: 'XL', onHand: 4 },
        ],
      },
    },
  });

  await prisma.product.create({
    data: {
      slug: 'indigo-khadi-co-ord',
      name: 'Indigo Khadi Co-ord',
      description:
        'Plant-dyed indigo khadi co-ord with clean contemporary lines. Each batch carries slight variation.',
      category: 'Co-ords',
      fabric: 'Khadi Cotton',
      color: 'Indigo',
      artisan: 'Bagru print atelier',
      origin: 'Rajasthan',
      status: ProductStatus.PUBLISHED,
      pricePaise: 629900,
      compareAtPaise: 799900,
      rating: 4.7,
      reviewCount: 198,
      images: {
        create: [
          {
            url: 'https://images.unsplash.com/photo-1558171813-4c088753af8f?auto=format&fit=crop&w=1000&q=80',
            sortOrder: 0,
          },
        ],
      },
      variants: {
        create: [
          { sku: 'IND-COORD-XS', size: 'XS', onHand: 0 },
          { sku: 'IND-COORD-S', size: 'S', onHand: 4 },
          { sku: 'IND-COORD-M', size: 'M', onHand: 7 },
          { sku: 'IND-COORD-L', size: 'L', onHand: 5 },
          { sku: 'IND-COORD-XL', size: 'XL', onHand: 3 },
        ],
      },
    },
  });

  console.log(`Seeded catalog (example id: ${product.id})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
