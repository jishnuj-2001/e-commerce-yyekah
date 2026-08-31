/**
 * Seed sample product reviews (+ photo attachments) for published products.
 * Run: npx ts-node --transpile-only prisma/seed-reviews.ts
 */
import { PrismaClient, ProductStatus } from '@prisma/client';

const prisma = new PrismaClient();

const AUTHORS = [
  'Ananya M.',
  'Priya S.',
  'Meera K.',
  'Divya R.',
  'Nisha T.',
  'Kavya P.',
  'Isha V.',
  'Sana A.',
  'Rhea D.',
  'Aditi N.',
];

const TITLES = [
  'Soft, beautiful drape',
  'Exactly as pictured',
  'Everyday favourite',
  'Worth the wait',
  'Calm luxury',
  'Fits true to size',
  'Fabric feels special',
  'Quietly elegant',
];

const BODIES = [
  'The cloth feels lived-in from the first wear — breathable and kind on skin. I have already reached for it twice this week.',
  'Colour is gentle in daylight and the finish looks hand-touched, not factory-flat. Packaging was lovely too.',
  'Sizing ran true for me. The silhouette is relaxed without looking oversized. Will order another shade.',
  'Bought this for travel and it folded small, shook out well, and still looked polished at dinner.',
  'Love the craft details up close. A few friends asked where it was from — that is always a good sign.',
  'Took a star off only because delivery took a day longer than expected. The piece itself is beautiful.',
  'Natural dye softness is real. Pairing it with simple gold jewellery feels right for work and weekends.',
  'Not trend-chasing — just a solid, calm garment I will keep for years. That is rare.',
];

function pick<T>(arr: T[], i: number): T {
  return arr[i % arr.length];
}

function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
}

async function main() {
  const products = await prisma.product.findMany({
    where: { status: ProductStatus.PUBLISHED },
    include: { images: { orderBy: { sortOrder: 'asc' }, take: 3 } },
    orderBy: { createdAt: 'asc' },
  });

  console.log(`Seeding reviews for ${products.length} products…`);

  for (let pi = 0; pi < products.length; pi++) {
    const product = products[pi];
    await prisma.productReviewImage.deleteMany({
      where: { review: { productId: product.id } },
    });
    await prisma.productReview.deleteMany({ where: { productId: product.id } });

    const count = 6 + (pi % 5); // 6–10 reviews per product
    let ratingSum = 0;

    for (let i = 0; i < count; i++) {
      const rating = i === 0 ? 5 : i === 1 ? 4 : 3 + ((pi + i) % 3); // mostly 4–5
      ratingSum += rating;
      const imgs = product.images.slice(0, i % 3 === 0 ? 2 : i % 2 === 0 ? 1 : 0);

      await prisma.productReview.create({
        data: {
          productId: product.id,
          authorName: pick(AUTHORS, pi * 3 + i),
          rating,
          title: pick(TITLES, pi + i),
          body: pick(BODIES, pi * 2 + i),
          verified: true,
          createdAt: daysAgo(2 + i * 5 + (pi % 7)),
          images: {
            create: imgs.map((img, idx) => ({
              url: img.url,
              alt: `${product.name} — patron photo ${idx + 1}`,
              sortOrder: idx,
            })),
          },
        },
      });
    }

    const avg = Math.round((ratingSum / count) * 10) / 10;
    await prisma.product.update({
      where: { id: product.id },
      data: { rating: avg, reviewCount: count },
    });
  }

  console.log('Done.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
