/**
 * Idempotent seed for banners + sample promotions (safe to re-run).
 * Usage: npx ts-node --transpile-only prisma/seed-promos.ts
 */
import { CouponType, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const bannerCount = await prisma.banner.count();
  if (bannerCount === 0) {
    await prisma.banner.createMany({
      data: [
        {
          title: 'Clothing that feels like home',
          subtitle:
            'Hand printing, natural dyeing, and embroidery — contemporary silhouettes rooted in Indian craft.',
          imageUrl:
            'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=2000&q=80',
          ctaLabel: 'Shop the collection',
          ctaHref: '/shop',
          sortOrder: 0,
        },
        {
          title: 'Small batches. Never mass.',
          subtitle: 'Limited atelier runs — each piece carries the maker’s hand.',
          imageUrl:
            'https://images.unsplash.com/photo-1469334031218-e382a71b716b?auto=format&fit=crop&w=1800&q=80',
          ctaLabel: 'Explore',
          ctaHref: '/shop',
          sortOrder: 1,
        },
        {
          title: 'Craft under the light',
          subtitle: 'Natural dye, block print, and soft linen for everyday wear.',
          imageUrl:
            'https://images.unsplash.com/photo-1558171813-4c088753af8f?auto=format&fit=crop&w=1600&q=80',
          ctaLabel: 'View offers',
          ctaHref: '/offers',
          sortOrder: 2,
        },
      ],
    });
    console.log('Seeded 3 home banners');
  } else {
    console.log(`Banners already present (${bannerCount})`);
  }

  await prisma.coupon.upsert({
    where: { code: 'SAVE10' },
    update: {
      label: '10% off above ₹2,999',
      type: CouponType.PERCENT,
      value: 10,
      minSubtotalPaise: 299900,
      autoApply: false,
      active: true,
    },
    create: {
      code: 'SAVE10',
      label: '10% off above ₹2,999',
      type: CouponType.PERCENT,
      value: 10,
      minSubtotalPaise: 299900,
      autoApply: false,
      active: true,
    },
  });

  await prisma.coupon.upsert({
    where: { code: 'FLAT500' },
    update: {
      label: '₹500 off above ₹4,999',
      type: CouponType.FIXED,
      value: 50000,
      minSubtotalPaise: 499900,
      autoApply: false,
      active: true,
    },
    create: {
      code: 'FLAT500',
      label: '₹500 off above ₹4,999',
      type: CouponType.FIXED,
      value: 50000,
      minSubtotalPaise: 499900,
      autoApply: false,
      active: true,
    },
  });

  await prisma.coupon.upsert({
    where: { code: 'AUTO5' },
    update: {
      label: '5% off automatically above ₹1,999',
      type: CouponType.PERCENT,
      value: 5,
      minSubtotalPaise: 199900,
      autoApply: true,
      active: true,
    },
    create: {
      code: 'AUTO5',
      label: '5% off automatically above ₹1,999',
      type: CouponType.PERCENT,
      value: 5,
      minSubtotalPaise: 199900,
      autoApply: true,
      active: true,
    },
  });

  console.log('Sample coupons ready: SAVE10, FLAT500, AUTO5 (auto)');

  await prisma.saleWindow.upsert({
    where: { id: 'seed-end-of-season' },
    update: {
      name: 'End of Season Sale',
      label: '15% off all kurtas & dresses',
      scope: 'CATEGORY',
      target: 'Kurtas',
      percentOff: 15,
      active: true,
    },
    create: {
      id: 'seed-end-of-season',
      name: 'End of Season Sale',
      label: '15% off all kurtas & dresses',
      scope: 'CATEGORY',
      target: 'Kurtas',
      percentOff: 15,
      active: true,
    },
  });
  console.log('Sample sale ready: 15% off Kurtas category');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
