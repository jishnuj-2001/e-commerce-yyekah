import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const CDN = "https://d2efygl3g5pghj.cloudfront.net/site";

async function main() {
  const aw26 = await prisma.collection.findFirst({
    where: { periodCode: "AW26" },
  });
  if (!aw26) throw new Error("AW26 missing");

  const hero = aw26.heroImageUrl || aw26.coverImageUrl || "";
  const sample = await prisma.product.findFirst({
    where: { collection: "AW26", status: "PUBLISHED" },
    include: { images: { orderBy: { sortOrder: "asc" }, take: 1 } },
  });
  const productImg = sample?.images?.[0]?.url || hero;

  const sections = [
    {
      type: "editorial",
      title: "Traceable fashion",
      body: "Indigo Loom opens the winter calendar with handwoven cottons, plant indigo, and embroidery held back so the cloth can lead. From soil and seed to spinning and sewing — pieces are cut once. When a size sells through, it stays gone.",
    },
    {
      type: "craft_story",
      title: "Dyeing",
      body: "Plant indigo and mineral baths, set by hand with weaving communities.",
      imageUrl: `${CDN}/yyekah-site-dye.png`,
    },
    {
      type: "craft_story",
      title: "Handloom",
      body: "Cloth woven once per season — no mill restocks, no rushed yards.",
      imageUrl: `${CDN}/yyekah-site-loom.png`,
    },
    {
      type: "craft_story",
      title: "Embroidery",
      body: "Measured stitch at neck and cuff — never loud, always lasting.",
      imageUrl: `${CDN}/yyekah-site-embroidery.png`,
    },
    {
      type: "editorial",
      title: "From loom to lasting wear",
      body: "Each piece is cut for daily life: breathable cloth, measured embroidery, and finishes that soften rather than fray.",
      imageUrl: productImg,
    },
  ];

  await prisma.collection.update({
    where: { id: aw26.id },
    data: { sectionsJson: sections },
  });
  console.log("AW26 craft sections + images patched; hero", hero);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
