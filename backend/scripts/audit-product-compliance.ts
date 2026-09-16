/**
 * Lists published products missing HSN, origin, or GST rate.
 * Run: npx ts-node scripts/audit-product-compliance.ts
 */
import { PrismaClient, ProductStatus } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const products = await prisma.product.findMany({
    where: { status: ProductStatus.PUBLISHED },
    select: {
      id: true,
      title: true,
      hsnCode: true,
      origin: true,
      gstRateBps: true,
    },
    orderBy: { title: 'asc' },
  });

  const missingHsn = products.filter((p) => !p.hsnCode?.trim());
  const missingOrigin = products.filter((p) => !p.origin?.trim());
  const missingGst = products.filter(
    (p) => p.gstRateBps == null || p.gstRateBps <= 0,
  );

  console.log(`Published products: ${products.length}`);
  console.log(`Missing HSN: ${missingHsn.length}`);
  console.log(`Missing origin: ${missingOrigin.length}`);
  console.log(`Missing GST rate: ${missingGst.length}`);

  if (missingHsn.length) {
    console.log('\n--- Missing HSN ---');
    for (const p of missingHsn) console.log(`  ${p.id}  ${p.title}`);
  }
  if (missingOrigin.length) {
    console.log('\n--- Missing origin ---');
    for (const p of missingOrigin) console.log(`  ${p.id}  ${p.title}`);
  }
  if (missingGst.length) {
    console.log('\n--- Missing GST rate ---');
    for (const p of missingGst) console.log(`  ${p.id}  ${p.title}`);
  }

  const pctComplete =
    products.length === 0
      ? 100
      : Math.round(
          ((products.length -
            new Set([
              ...missingHsn.map((p) => p.id),
              ...missingOrigin.map((p) => p.id),
              ...missingGst.map((p) => p.id),
            ]).size) /
            products.length) *
            100,
        );

  console.log(`\nCatalog compliance (any field complete): ~${pctComplete}%`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
