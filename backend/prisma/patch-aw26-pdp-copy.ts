/**
 * Enrich AW26 product PDP copy (description + care) when thin.
 *   npx ts-node --transpile-only prisma/patch-aw26-pdp-copy.ts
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
  });

  let n = 0;
  for (const p of products) {
    const desc = (p.description || "").trim();
    const care = (p.care || "").trim();
    const fabric = p.fabric || "natural fibre";
    const nextDesc =
      desc.length >= 80
        ? desc
        : [
            desc || `${p.name}.`,
            `Cut for the Neelambari winter edition — ${fabric}, measured ease, no restocks once a size sells through.`,
            "Worn by both male and female models in one size where marked; see style spotlight for heights and measurements.",
          ]
            .filter(Boolean)
            .join("\n\n");
    const nextCare =
      care.length >= 20
        ? care
        : "Gentle wash cold. Dry flat away from direct sun. Steam only — no iron on embroidery. Store folded.";

    if (nextDesc === desc && nextCare === care) continue;

    await prisma.product.update({
      where: { id: p.id },
      data: {
        description: nextDesc,
        care: nextCare,
      },
    });
    n += 1;
    console.log("enriched", p.slug || p.id);
  }
  console.log(`Done. Enriched ${n} products.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
