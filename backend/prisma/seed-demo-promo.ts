/**
 * Idempotent demo: 1 sale + 1 coupon + 1 sale banner (sortOrder 0 = first in carousel).
 * Usage (from backend/): npx ts-node --transpile-only prisma/seed-demo-promo.ts
 */
import { CouponType, PrismaClient, SaleScope } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Prefer an existing product image so the banner matches live media.
  const productImage = await prisma.productImage.findFirst({
    orderBy: { sortOrder: 'asc' },
    select: { url: true },
  });
  const existingBanner = await prisma.banner.findFirst({
    where: { active: true },
    orderBy: { sortOrder: 'asc' },
    select: { imageUrl: true },
  });
  const imageUrl =
    productImage?.url ||
    existingBanner?.imageUrl ||
    'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=2000&q=80';

  // Push other banners down so this sale slide leads the carousel.
  await prisma.banner.updateMany({
    data: { sortOrder: { increment: 1 } },
  });

  const coupon = await prisma.coupon.upsert({
    where: { code: 'YYEKAH15' },
    update: {
      label: '15% off above ₹2,499',
      type: CouponType.PERCENT,
      value: 15,
      minSubtotalPaise: 249900,
      autoApply: false,
      active: true,
      usageLimit: null,
    },
    create: {
      code: 'YYEKAH15',
      label: '15% off above ₹2,499',
      type: CouponType.PERCENT,
      value: 15,
      minSubtotalPaise: 249900,
      autoApply: false,
      active: true,
    },
  });

  const existingSale = await prisma.saleWindow.findFirst({
    where: { name: 'Demo Kurta Festive Sale' },
  });
  const sale = existingSale
    ? await prisma.saleWindow.update({
        where: { id: existingSale.id },
        data: {
          label: '15% off Kurtas',
          scope: SaleScope.CATEGORY,
          target: 'Kurtas',
          percentOff: 15,
          active: true,
          startsAt: null,
          endsAt: null,
        },
      })
    : await prisma.saleWindow.create({
        data: {
          name: 'Demo Kurta Festive Sale',
          label: '15% off Kurtas',
          scope: SaleScope.CATEGORY,
          target: 'Kurtas',
          percentOff: 15,
          active: true,
        },
      });

  const saleBanner = await prisma.banner.upsert({
    where: { id: 'demo-sale-banner' },
    update: {
      title: 'Festive edit · 15% off Kurtas',
      subtitle:
        'Limited atelier sale on Kurtas — natural dye and handloom, for a short while.',
      imageUrl,
      ctaLabel: 'Shop Kurtas on sale',
      ctaHref: '/shop?category=Kurtas',
      sortOrder: 0,
      active: true,
      startsAt: null,
      endsAt: null,
      linkKind: 'SALE',
      linkId: sale.id,
    },
    create: {
      id: 'demo-sale-banner',
      title: 'Festive edit · 15% off Kurtas',
      subtitle:
        'Limited atelier sale on Kurtas — natural dye and handloom, for a short while.',
      imageUrl,
      ctaLabel: 'Shop Kurtas on sale',
      ctaHref: '/shop?category=Kurtas',
      sortOrder: 0,
      active: true,
      linkKind: 'SALE',
      linkId: sale.id,
    },
  });

  console.log(
    JSON.stringify(
      {
        banner: {
          id: saleBanner.id,
          title: saleBanner.title,
          sortOrder: saleBanner.sortOrder,
          linkKind: saleBanner.linkKind,
          linkId: saleBanner.linkId,
          note: 'Lowest sortOrder shows first; hides when linked sale is off',
        },
        coupon: { code: coupon.code, label: coupon.label },
        sale: {
          id: sale.id,
          name: sale.name,
          scope: sale.scope,
          target: sale.target,
          percentOff: sale.percentOff,
        },
      },
      null,
      2,
    ),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
