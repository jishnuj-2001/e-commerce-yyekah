/**
 * Delete all magazine collections, then seed one LIVE Default-template collection
 * with 20 Unisex products (male image then female), models, and complete-the-look.
 *
 *   npm run seed:demo-collections
 */
import {
  PrismaClient,
  CollectionStatus,
  ProductStatus,
} from "@prisma/client";
import * as path from "path";
import * as dotenv from "dotenv";

dotenv.config({ path: path.join(__dirname, "../.env") });

const prisma = new PrismaClient();

const COLLECTION_SLUG = "ss26-look";
const PERIOD = "SS26";
const PRODUCT_PREFIX = "ss26-look-";

type Kind = "multi" | "onesize" | "accessory";

type Spec = {
  slug: string;
  name: string;
  category: string;
  kind: Kind;
  price: number;
  isOriginal: boolean;
  fabric: string;
};

const SPECS: Spec[] = [
  { slug: `${PRODUCT_PREFIX}column-shirt`, name: "Unisex Column Shirt", category: "Tops", kind: "multi", price: 4800, isOriginal: true, fabric: "Handloom cotton" },
  { slug: `${PRODUCT_PREFIX}wide-trouser`, name: "Unisex Wide Trouser", category: "Bottoms", kind: "multi", price: 5200, isOriginal: true, fabric: "Handloom cotton" },
  { slug: `${PRODUCT_PREFIX}relaxed-kurta`, name: "Unisex Relaxed Kurta", category: "Kurtas", kind: "multi", price: 5600, isOriginal: true, fabric: "Handloom cotton" },
  { slug: `${PRODUCT_PREFIX}overshirt`, name: "Unisex Overshirt", category: "Tops", kind: "multi", price: 6100, isOriginal: false, fabric: "Linen" },
  { slug: `${PRODUCT_PREFIX}drawstring-pant`, name: "Unisex Drawstring Pant", category: "Bottoms", kind: "multi", price: 4900, isOriginal: false, fabric: "Linen" },
  { slug: `${PRODUCT_PREFIX}wrap-dress`, name: "Unisex Wrap Dress", category: "Dresses", kind: "multi", price: 7400, isOriginal: true, fabric: "Handloom cotton" },
  { slug: `${PRODUCT_PREFIX}boxy-tee`, name: "Unisex Boxy Tee", category: "Tops", kind: "multi", price: 2800, isOriginal: false, fabric: "Cotton" },
  { slug: `${PRODUCT_PREFIX}long-vest`, name: "Unisex Long Vest", category: "Layers", kind: "multi", price: 4300, isOriginal: true, fabric: "Handloom cotton" },
  { slug: `${PRODUCT_PREFIX}easy-jacket`, name: "Unisex Easy Jacket", category: "Layers", kind: "multi", price: 8900, isOriginal: true, fabric: "Linen" },
  { slug: `${PRODUCT_PREFIX}palazzo`, name: "Unisex Palazzo", category: "Bottoms", kind: "multi", price: 5400, isOriginal: false, fabric: "Handloom cotton" },
  { slug: `${PRODUCT_PREFIX}column-dress`, name: "Unisex Column Dress", category: "Dresses", kind: "onesize", price: 7200, isOriginal: true, fabric: "Handloom cotton" },
  { slug: `${PRODUCT_PREFIX}poncho`, name: "Unisex Poncho", category: "Layers", kind: "onesize", price: 6400, isOriginal: true, fabric: "Handloom cotton" },
  { slug: `${PRODUCT_PREFIX}kaftan`, name: "Unisex Kaftan", category: "Dresses", kind: "onesize", price: 6800, isOriginal: false, fabric: "Linen" },
  { slug: `${PRODUCT_PREFIX}coord-shirt`, name: "Unisex Coord Shirt", category: "Tops", kind: "onesize", price: 5100, isOriginal: false, fabric: "Handloom cotton" },
  { slug: `${PRODUCT_PREFIX}ink-stole`, name: "Ink Texture Stole", category: "Scarves", kind: "accessory", price: 2200, isOriginal: false, fabric: "Indigo cloth" },
  { slug: `${PRODUCT_PREFIX}soft-scarf`, name: "Soft Weave Scarf", category: "Scarves", kind: "accessory", price: 1900, isOriginal: false, fabric: "Cotton" },
  { slug: `${PRODUCT_PREFIX}studio-tote`, name: "Studio Tote", category: "Bags", kind: "accessory", price: 3600, isOriginal: false, fabric: "Cotton canvas" },
  { slug: `${PRODUCT_PREFIX}soft-bag`, name: "Soft Crossbody", category: "Bags", kind: "accessory", price: 3200, isOriginal: false, fabric: "Cotton canvas" },
  { slug: `${PRODUCT_PREFIX}leather-slide`, name: "Leather Slide", category: "Footwear", kind: "accessory", price: 4100, isOriginal: false, fabric: "Leather" },
  { slug: `${PRODUCT_PREFIX}canvas-slipon`, name: "Canvas Slip-on", category: "Footwear", kind: "accessory", price: 2900, isOriginal: false, fabric: "Canvas" },
];

function shopHref() {
  return `/shop?collection=${PERIOD}`;
}

async function imagePairs(): Promise<[string, string][]> {
  const rows = await prisma.productImage.findMany({
    orderBy: { sortOrder: "asc" },
    select: { url: true, productId: true, sortOrder: true },
  });
  const byProduct = new Map<string, string[]>();
  for (const r of rows) {
    const list = byProduct.get(r.productId) || [];
    if (r.url && !list.includes(r.url)) list.push(r.url);
    byProduct.set(r.productId, list);
  }
  const pairs: [string, string][] = [];
  for (const list of byProduct.values()) {
    if (list.length >= 2) pairs.push([list[0], list[1]]);
    else if (list.length === 1) pairs.push([list[0], list[0]]);
  }
  if (!pairs.length) {
    const fallback = "https://placehold.co/1200x1600/e8e4dc/1a1a1a?text=YYEKAH";
    pairs.push([fallback, fallback]);
  }
  return pairs;
}

async function ensureModels(maleUrl: string, femaleUrl: string) {
  let ravi = await prisma.modelProfile.findFirst({ where: { name: "Ravi" } });
  let asha = await prisma.modelProfile.findFirst({ where: { name: "Asha" } });
  if (!ravi) {
    ravi = await prisma.modelProfile.create({
      data: {
        name: "Ravi",
        presentation: "male",
        heightCm: 183,
        heightLabel: "183 cm",
        imageUrl: maleUrl,
        description: "183 cm. Wears Unisex relaxed / one-size silhouettes.",
        badgeLabel: "Studio",
        profileJson: { chest: "96 cm", waist: "78 cm", notes: "Regular shoulder" },
      },
    });
  } else {
    ravi = await prisma.modelProfile.update({
      where: { id: ravi.id },
      data: {
        presentation: "male",
        heightCm: ravi.heightCm ?? 183,
        heightLabel: ravi.heightLabel || "183 cm",
        imageUrl: ravi.imageUrl || maleUrl,
        description:
          ravi.description ||
          "183 cm. Wears Unisex relaxed / one-size silhouettes.",
      },
    });
  }
  if (!asha) {
    asha = await prisma.modelProfile.create({
      data: {
        name: "Asha",
        presentation: "female",
        heightCm: 170,
        heightLabel: "170 cm",
        imageUrl: femaleUrl,
        description: "170 cm. Wears Unisex relaxed / one-size silhouettes.",
        badgeLabel: "Atelier",
        profileJson: { chest: "84 cm", waist: "66 cm", hips: "92 cm" },
      },
    });
  } else {
    asha = await prisma.modelProfile.update({
      where: { id: asha.id },
      data: {
        presentation: "female",
        heightCm: asha.heightCm ?? 170,
        heightLabel: asha.heightLabel || "170 cm",
        imageUrl: asha.imageUrl || femaleUrl,
        description:
          asha.description ||
          "170 cm. Wears Unisex relaxed / one-size silhouettes.",
      },
    });
  }
  return { ravi, asha };
}

function defaultSections(opts: {
  title: string;
  subtitle: string;
  heroImage: string;
  gallery: string[];
  overviewGallery?: string[];
  productIds: string[];
  featuredIds: string[];
  craftImages: string[];
}) {
  const shop = shopHref();
  return [
    {
      key: "hero",
      type: "hero",
      visible: true,
      title: opts.title,
      body: opts.subtitle,
      imageUrl: opts.heroImage,
      mobileImageUrl: opts.heroImage,
      videoUrl: "",
      mobileVideoUrl: "",
      contentPosition: "left",
      imageFit: "cover",
      viewportHeightPct: 100,
      titleMode: "text",
      titleInImage: true,
      ctaLabel: "Explore Collection",
      ctaHref: shop,
      reveal: "fade",
      revealText: "fade",
      revealMedia: "fade",
      gradientSides: {
        top: true,
        bottom: true,
        left: true,
        right: true,
        intensity: 55,
      },
      productIds: [],
      buttons: [],
      galleryUrls: [],
      cards: [],
      textSlides: [],
    },
    {
      key: "overview",
      type: "overview",
      visible: true,
      title: "The season",
      body: opts.subtitle || "Campaign stills — paced looks across the drop.",
      galleryUrls: opts.overviewGallery?.length
        ? opts.overviewGallery
        : opts.gallery.slice(0, 5),
      reveal: "fade-up",
      revealText: "fade-up",
      revealMedia: "fade",
    },
    {
      key: "photoshoot",
      type: "photoshoot",
      visible: true,
      title: "",
      body: "",
      galleryUrls: opts.gallery,
      productIds: opts.featuredIds,
      reveal: "fade-up",
      revealText: "fade-up",
      revealMedia: "fade",
    },
    {
      key: "craft",
      type: "craft_notes",
      visible: true,
      title: "",
      craftMode: "auto",
      cards: [
        {
          imageUrl: opts.craftImages[0] || "",
          title: "Handloom",
          body: "Cloth from loom and dye vat — paced for the people who make each piece.",
        },
        {
          imageUrl: opts.craftImages[1] || opts.craftImages[0] || "",
          title: "Dye",
          body: "Natural and vat colour, never rushed into restock cycles.",
        },
        {
          imageUrl: opts.craftImages[2] || opts.craftImages[0] || "",
          title: "Cut",
          body: "Shared silhouettes. Male look first, female second.",
        },
      ],
      textSlides: [
        {
          heading: "Made once",
          body: "When a size sells through, it stays gone. We produce once per season.",
        },
        {
          heading: "Unisex cut",
          body: "One pattern, two references — Ravi then Asha — so you can read the drape both ways.",
        },
        {
          heading: "Complete the look",
          body: "Scarves, bags, footwear — and the originals they were shot with.",
        },
      ],
      reveal: "fade-up",
      revealText: "fade",
      revealMedia: "fade",
    },
  ];
}

async function main() {
  if (SPECS.length !== 20) {
    throw new Error(`Expected 20 product specs, got ${SPECS.length}`);
  }

  console.log("==> Deleting all magazine collections…");
  await prisma.collectionProduct.deleteMany({});
  await prisma.collection.deleteMany({});

  const existingSeed = await prisma.product.findMany({
    where: { slug: { startsWith: PRODUCT_PREFIX } },
    select: { id: true },
  });
  if (existingSeed.length) {
    await prisma.product.deleteMany({
      where: { id: { in: existingSeed.map((p) => p.id) } },
    });
  }

  const pairs = await imagePairs();
  const { ravi, asha } = await ensureModels(pairs[0][0], pairs[0][1]);
  const warehouse = await prisma.warehouse.findFirst({
    where: { isPrimary: true },
  });

  console.log("==> Creating 20 Unisex products…");
  const created: { spec: Spec; id: string }[] = [];

  for (let i = 0; i < SPECS.length; i++) {
    const spec = SPECS[i];
    const [male, female] = pairs[i % pairs.length];
    const oneSize = spec.kind !== "multi";
    const sizes = oneSize ? ["One Size"] : ["S", "M", "L"];
    const product = await prisma.product.create({
      data: {
        slug: spec.slug,
        name: spec.name,
        description: `${spec.name}. Unisex cut. Photographed on Ravi, then Asha. ${
          oneSize ? "One size." : "Graded S–M–L."
        }`,
        category: spec.category,
        categories: [spec.category],
        collection: PERIOD,
        collections: [PERIOD],
        fabric: spec.fabric,
        audience: "Unisex",
        audiences: ["Unisex"],
        fit: oneSize ? "One size" : "Relaxed",
        fits: [oneSize ? "One size" : "Relaxed"],
        status: ProductStatus.PUBLISHED,
        pricePaise: spec.price * 100,
        isOriginal: spec.isOriginal,
        care: "Gentle wash cold. Dry flat. Steam only.",
        images: {
          create: [
            { url: male, sortOrder: 0, alt: `${spec.name} · worn by Ravi` },
            { url: female, sortOrder: 1, alt: `${spec.name} · worn by Asha` },
          ],
        },
        variants: {
          create: sizes.map((size, si) => ({
            sku: `${spec.slug}-${size}`.toUpperCase().replace(/\s+/g, "-").slice(0, 40),
            size,
            onHand: oneSize ? 10 : 8 - si,
            reserved: 0,
          })),
        },
        modelLinks: {
          create: [
            {
              modelId: ravi.id,
              sortOrder: 0,
              wearingSize: oneSize ? "One Size" : "M",
              fitNote: oneSize
                ? "Shown in one size — relaxed through the body."
                : "Shown in M. Relaxed Unisex drape.",
            },
            {
              modelId: asha.id,
              sortOrder: 1,
              wearingSize: oneSize ? "One Size" : "S",
              fitNote: oneSize
                ? "Shown in one size — same piece as the male look."
                : "Shown in S. Same Unisex pattern.",
            },
          ],
        },
      },
      include: { variants: true },
    });

    if (warehouse) {
      for (const v of product.variants) {
        await prisma.stockLevel.create({
          data: {
            warehouseId: warehouse.id,
            variantId: v.id,
            onHand: v.onHand,
            reserved: 0,
          },
        });
      }
    }

    created.push({ spec, id: product.id });
    console.log(`  ✓ ${spec.slug} (${sizes.join("/")})`);
  }

  const bySlug = new Map(created.map((c) => [c.spec.slug, c.id]));
  const accessoryIds = created
    .filter((c) => c.spec.kind === "accessory")
    .map((c) => c.id);
  const originalIds = created
    .filter((c) => c.spec.isOriginal)
    .map((c) => c.id);

  console.log("==> Complete the look (scarves, bags, footwear + originals)…");
  for (const row of created) {
    if (row.spec.kind === "accessory") {
      await prisma.product.update({
        where: { id: row.id },
        data: { lookProductIds: [] },
      });
      continue;
    }
    const looks: string[] = [];
    // Typical complete-the-look: scarf, bag, footwear
    const stole = bySlug.get(`${PRODUCT_PREFIX}ink-stole`);
    const scarf = bySlug.get(`${PRODUCT_PREFIX}soft-scarf`);
    const tote = bySlug.get(`${PRODUCT_PREFIX}studio-tote`);
    const bag = bySlug.get(`${PRODUCT_PREFIX}soft-bag`);
    const slide = bySlug.get(`${PRODUCT_PREFIX}leather-slide`);
    const slip = bySlug.get(`${PRODUCT_PREFIX}canvas-slipon`);
    const extras = [stole, tote, slide, scarf, bag, slip].filter(
      (id): id is string => Boolean(id) && id !== row.id,
    );
    looks.push(...extras.slice(0, 3));
    const otherOriginal = originalIds.find((id) => id !== row.id);
    if (otherOriginal && row.spec.isOriginal) looks.push(otherOriginal);
    await prisma.product.update({
      where: { id: row.id },
      data: { lookProductIds: looks.slice(0, 4) },
    });
  }

  const productIds = created.map((c) => c.id);
  const featuredIds = productIds.slice(0, 6);
  const heroImage = pairs[0][0];
  const gallery = pairs.slice(0, 6).map((p) => p[0]);
  const overviewGallery = pairs.slice(0, 5).map((p) => p[1] || p[0]);
  const craftImages = [pairs[0][1], pairs[1]?.[0] || pairs[0][0], pairs[2]?.[1] || pairs[0][0]];

  const sectionsJson = defaultSections({
    title: "The Look",
    subtitle: "Unisex cut, photographed male then female.",
    heroImage,
    gallery,
    overviewGallery,
    productIds,
    featuredIds,
    craftImages,
  });

  await prisma.collection.updateMany({
    where: { featuredOnHome: true },
    data: { featuredOnHome: false },
  });

  const col = await prisma.collection.create({
    data: {
      slug: COLLECTION_SLUG,
      title: "The Look",
      subtitle: "New in",
      periodCode: PERIOD,
      status: CollectionStatus.LIVE,
      featuredOnHome: true,
      publishAt: new Date(),
      navLabel: "The Look",
      coverImageUrl: heroImage,
      heroImageUrl: heroImage,
      mobileHeroImageUrl: heroImage,
      lookJson: {
        templateId: "default",
        ctaLabel: "Explore Collection",
        announcementEnabled: true,
        announcementText: "Now showing · The Look · SS26",
      },
      sectionsJson,
      products: {
        create: productIds.map((productId, i) => ({
          productId,
          sortOrder: i,
        })),
      },
    },
  });

  const multi = created.filter((c) => c.spec.kind === "multi").length;
  const onesize = created.filter((c) => c.spec.kind === "onesize").length;
  const acc = created.filter((c) => c.spec.kind === "accessory").length;

  console.log("==> Smoke");
  if (productIds.length !== 20) throw new Error("expected 20 products");
  if (multi !== 10 || onesize !== 4 || acc !== 6) {
    throw new Error(`size mix mismatch multi=${multi} os=${onesize} acc=${acc}`);
  }
  const linked = await prisma.collectionProduct.count({
    where: { collectionId: col.id },
  });
  if (linked !== 20) throw new Error(`expected 20 collection links, got ${linked}`);
  const live = await prisma.collection.count({ where: { status: "LIVE" } });
  if (live !== 1) throw new Error(`expected 1 LIVE collection, got ${live}`);
  const sample = await prisma.product.findUniqueOrThrow({
    where: { slug: `${PRODUCT_PREFIX}column-shirt` },
    include: { images: { orderBy: { sortOrder: "asc" } }, modelLinks: true },
  });
  if (sample.images.length < 2) throw new Error("male then female images missing");
  if (sample.modelLinks.length < 2) throw new Error("model details missing");
  if (!Array.isArray(sample.lookProductIds) || sample.lookProductIds.length < 3) {
    throw new Error("complete the look missing accessories");
  }

  console.log(`  collection ${col.slug} LIVE featured`);
  console.log(`  products 20 (multi ${multi} / one-size ${onesize} / accessory ${acc})`);
  console.log("Done.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
