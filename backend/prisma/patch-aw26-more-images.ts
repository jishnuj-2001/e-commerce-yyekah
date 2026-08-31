/**
 * Expand AW26 (featured / new collection) product galleries to 4+ images
 * by reusing sibling look URLs already in the catalog. Idempotent.
 *
 *   npx ts-node --transpile-only prisma/patch-aw26-more-images.ts
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const products = await prisma.product.findMany({
    where: {
      OR: [
        { collection: "AW26" },
        { collections: { has: "AW26" } },
      ],
      status: "PUBLISHED",
    },
    include: {
      images: { orderBy: { sortOrder: "asc" } },
    },
    orderBy: { createdAt: "asc" },
  });

  if (!products.length) {
    console.log("No AW26 products");
    return;
  }

  const pool = products.flatMap((p) => p.images.map((i) => i.url));
  let touched = 0;

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    const existing = p.images.map((img) => img.url);
    if (existing.length >= 4) continue;

    const extras: string[] = [];
    // Prefer next products' images for variety (look continuity)
    for (let step = 1; step < products.length && extras.length < 4; step++) {
      const sibling = products[(i + step) % products.length];
      for (const img of sibling.images) {
        if (!existing.includes(img.url) && !extras.includes(img.url)) {
          extras.push(img.url);
          if (existing.length + extras.length >= 4) break;
        }
      }
    }
    // Fallback pool
    for (const url of pool) {
      if (existing.length + extras.length >= 4) break;
      if (!existing.includes(url) && !extras.includes(url)) extras.push(url);
    }

    if (!extras.length) continue;

    let sort = existing.length;
    for (const url of extras.slice(0, 4 - existing.length)) {
      await prisma.productImage.create({
        data: {
          productId: p.id,
          url,
          sortOrder: sort++,
        },
      });
    }
    touched += 1;
    console.log(
      `+${Math.min(extras.length, 4 - existing.length)} images → ${p.slug || p.id}`,
    );
  }

  console.log(`Done. Expanded ${touched} AW26 products.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
