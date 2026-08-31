/**
 * One-off: set lookProductIds cross-links on existing catalog
 * (kurta/set/tunic → bottoms + accessory).
 *
 * Usage: npx ts-node -r tsconfig-paths/register scripts/set-look-product-ids.ts
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const all = await prisma.product.findMany({
    select: { id: true, category: true, slug: true, name: true },
  });
  const bottoms = all.filter((p) =>
    /bottoms|trousers|palazzo|skirt|pants/i.test(
      `${p.category} ${p.name} ${p.slug}`,
    ),
  );
  const accessories = all.filter((p) =>
    /accessories|stole|scarf/i.test(`${p.category} ${p.name} ${p.slug}`),
  );
  const hosts = all.filter((p) =>
    /kurtas|sets|tunics|dresses|tops|outerwear/i.test(p.category),
  );
  let updated = 0;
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
    updated++;
  }
  console.log(`Updated lookProductIds on ${updated} products`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
