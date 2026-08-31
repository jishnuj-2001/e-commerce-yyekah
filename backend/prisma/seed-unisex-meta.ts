/**
 * Seed metaobjects + unisex / one-size products with male→female image pairs + model profiles.
 *
 *   npx ts-node --transpile-only prisma/seed-unisex-meta.ts
 */
import { PrismaClient, ProductStatus } from "@prisma/client";
import {
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

dotenv.config({ path: path.join(__dirname, "../.env") });

const prisma = new PrismaClient();
const CDN = process.env.MEDIA_CDN_DOMAIN || "";
const BUCKET = process.env.MEDIA_BUCKET || "";
const REGION = process.env.AWS_REGION || "ap-south-1";

const ASSETS = path.join(
  process.env.USERPROFILE || "",
  ".cursor",
  "projects",
  "c-Users-nandu-OneDrive-Documents-yyekah-phase-1-e-commerce-yyekah",
  "assets",
);

function publicUrl(key: string) {
  return CDN
    ? `https://${CDN}/${key}`
    : `https://${BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
}

async function uploadFile(s3: S3Client, localPath: string, key: string) {
  if (!BUCKET || !fs.existsSync(localPath)) {
    console.warn("skip upload", localPath);
    return null;
  }
  const body = fs.readFileSync(localPath);
  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: body,
      ContentType: "image/png",
    }),
  );
  return publicUrl(key);
}

async function ensureDefs() {
  const specs = [
    {
      type: "audience",
      label: "Audience",
      facetKey: "gender",
      entries: [
        { handle: "unisex", title: "Unisex" },
        { handle: "women", title: "Women" },
        { handle: "men", title: "Men" },
      ],
    },
    {
      type: "fit",
      label: "Fit",
      facetKey: "fit",
      entries: [
        { handle: "one-size", title: "One size" },
        { handle: "relaxed", title: "Relaxed" },
        { handle: "regular", title: "Regular" },
      ],
    },
    {
      type: "fabric_family",
      label: "Fabric family",
      facetKey: null as string | null,
      entries: [
        { handle: "handloom-cotton", title: "Handloom cotton" },
        { handle: "linen", title: "Linen" },
        { handle: "indigo-cloth", title: "Indigo cloth" },
      ],
    },
  ];

  const byType: Record<string, { defId: string; entries: Record<string, string> }> =
    {};

  for (const [i, spec] of specs.entries()) {
    let def = await prisma.metaobjectDefinition.findUnique({
      where: { type: spec.type },
    });
    if (!def) {
      def = await prisma.metaobjectDefinition.create({
        data: {
          type: spec.type,
          label: spec.label,
          facetKey: spec.facetKey,
          sortOrder: i,
          fieldSchema: [{ key: "note", label: "Note", fieldType: "text" }],
        },
      });
    }
    const entries: Record<string, string> = {};
    for (const [j, e] of spec.entries.entries()) {
      let row = await prisma.metaobject.findUnique({
        where: {
          definitionId_handle: { definitionId: def.id, handle: e.handle },
        },
      });
      if (!row) {
        row = await prisma.metaobject.create({
          data: {
            definitionId: def.id,
            handle: e.handle,
            title: e.title,
            sortOrder: j,
          },
        });
      }
      entries[e.handle] = row.id;
    }
    byType[spec.type] = { defId: def.id, entries };
  }
  return byType;
}

async function ensureModels(imageMale: string | null, imageFemale: string | null) {
  let ravi = await prisma.modelProfile.findFirst({ where: { name: "Ravi" } });
  let asha = await prisma.modelProfile.findFirst({ where: { name: "Asha" } });

  if (!ravi) {
    ravi = await prisma.modelProfile.create({
      data: {
        name: "Ravi",
        presentation: "male",
        heightCm: 183,
        imageUrl: imageMale,
        description: "Wears relaxed / one-size silhouettes. Reference for unisex tops.",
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
        imageUrl: imageMale || ravi.imageUrl,
        profileJson: {
          chest: "96 cm",
          waist: "78 cm",
          notes: "Regular shoulder",
        },
      },
    });
  }

  if (!asha) {
    asha = await prisma.modelProfile.create({
      data: {
        name: "Asha",
        presentation: "female",
        heightCm: 170,
        imageUrl: imageFemale,
        description: "Wears relaxed / one-size silhouettes. Reference for unisex layers.",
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
        imageUrl: imageFemale || asha.imageUrl,
        profileJson: { chest: "84 cm", waist: "66 cm", hips: "92 cm" },
      },
    });
  }

  return { ravi, asha };
}

async function main() {
  const s3 = new S3Client({ region: REGION });
  const maleDress = await uploadFile(
    s3,
    path.join(ASSETS, "unisex-male-dress.png"),
    "products/unisex-male-dress.png",
  );
  const femaleDress = await uploadFile(
    s3,
    path.join(ASSETS, "unisex-female-dress.png"),
    "products/unisex-female-dress.png",
  );
  const maleCoord = await uploadFile(
    s3,
    path.join(ASSETS, "unisex-male-coord.png"),
    "products/unisex-male-coord.png",
  );
  const femaleCoord = await uploadFile(
    s3,
    path.join(ASSETS, "unisex-female-coord.png"),
    "products/unisex-female-coord.png",
  );

  // Fallback: reuse existing published product images if upload skipped
  const existing = await prisma.productImage.findMany({
    take: 8,
    orderBy: { sortOrder: "asc" },
    select: { url: true },
  });
  const fallbacks = existing.map((i) => i.url);

  const img = (preferred: string | null, i: number) =>
    preferred || fallbacks[i % Math.max(1, fallbacks.length)] || "";

  const meta = await ensureDefs();
  const { ravi, asha } = await ensureModels(
    img(maleDress, 0),
    img(femaleDress, 1),
  );

  const warehouse = await prisma.warehouse.findFirst({
    where: { isPrimary: true },
  });

  const products = [
    {
      slug: "aw26-unisex-column-dress",
      name: "Unisex Column Dress",
      description:
        "One-size column dress in ivory handloom. Cut for shared wear — male look first, female second.",
      category: "Dresses",
      priceInr: 7200,
      male: img(maleDress, 0),
      female: img(femaleDress, 1),
      fabric: "Handloom cotton",
    },
    {
      slug: "aw26-unisex-charcoal-coord",
      name: "Unisex Charcoal Coord",
      description:
        "One-size charcoal co-ord. Oversized shirt + wide trousers. Shared silhouette.",
      category: "Sets",
      priceInr: 8900,
      male: img(maleCoord, 2),
      female: img(femaleCoord, 3),
      fabric: "Handloom cotton",
    },
    {
      slug: "aw26-unisex-ink-stole",
      name: "Unisex Ink Texture Stole",
      description: "One-size textured stole. Wrap it either way.",
      category: "Accessories",
      priceInr: 2200,
      male: img(maleDress, 4),
      female: img(femaleDress, 5),
      fabric: "Indigo cloth",
    },
    {
      slug: "ss25-unisex-linen-shirt",
      name: "Unisex Linen Overshirt",
      description: "One-size linen overshirt. Soft wash, open collar.",
      category: "Tops",
      priceInr: 4800,
      male: img(maleCoord, 0),
      female: img(femaleCoord, 1),
      fabric: "Linen",
    },
  ];

  const audienceUnisex = meta.audience.entries.unisex;
  const fitOne = meta.fit.entries["one-size"];
  const fabricHandloom = meta.fabric_family.entries["handloom-cotton"];
  const fabricLinen = meta.fabric_family.entries.linen;
  const fabricIndigo = meta.fabric_family.entries["indigo-cloth"];

  for (const p of products) {
    if (!p.male || !p.female) {
      console.warn("skip", p.slug, "missing images");
      continue;
    }
    let product = await prisma.product.findUnique({ where: { slug: p.slug } });
    if (!product) {
      product = await prisma.product.create({
        data: {
          slug: p.slug,
          name: p.name,
          description: p.description,
          category: p.category,
          collection: p.slug.startsWith("ss25") ? "SS25" : "AW26",
          collections: [p.slug.startsWith("ss25") ? "SS25" : "AW26"],
          fabric: p.fabric,
          categories: [p.category],
          status: ProductStatus.PUBLISHED,
          pricePaise: p.priceInr * 100,
          isOriginal: true,
          care: "Gentle wash cold. Dry flat. Steam only.",
          images: {
            create: [
              { url: p.male, sortOrder: 0, alt: `${p.name} · worn by Ravi` },
              { url: p.female, sortOrder: 1, alt: `${p.name} · worn by Asha` },
            ],
          },
          variants: {
            create: [
              {
                sku: `${p.slug}-OS`.toUpperCase().slice(0, 40),
                size: "One Size",
                onHand: 8,
                reserved: 0,
              },
            ],
          },
        },
        include: { variants: true },
      });
      if (warehouse && product.variants[0]) {
        await prisma.stockLevel.create({
          data: {
            warehouseId: warehouse.id,
            variantId: product.variants[0].id,
            onHand: 8,
            reserved: 0,
          },
        });
      }
      console.log("created", p.slug);
    } else {
      await prisma.productImage.deleteMany({ where: { productId: product.id } });
      await prisma.productImage.createMany({
        data: [
          { productId: product.id, url: p.male, sortOrder: 0, alt: `${p.name} · worn by Ravi` },
          { productId: product.id, url: p.female, sortOrder: 1, alt: `${p.name} · worn by Asha` },
        ],
      });
      console.log("updated images", p.slug);
    }

    await prisma.productModel.deleteMany({ where: { productId: product.id } });
    await prisma.productModel.createMany({
      data: [
        {
          productId: product.id,
          modelId: ravi.id,
          sortOrder: 0,
          wearingSize: "One Size",
        },
        {
          productId: product.id,
          modelId: asha.id,
          sortOrder: 1,
          wearingSize: "One Size",
        },
      ],
    });

    const metaIds = [
      audienceUnisex,
      fitOne,
      p.fabric.includes("Linen")
        ? fabricLinen
        : p.fabric.includes("Indigo")
          ? fabricIndigo
          : fabricHandloom,
    ].filter(Boolean);

    await prisma.productMetaobjectLink.deleteMany({
      where: { productId: product.id },
    });
    await prisma.productMetaobjectLink.createMany({
      data: metaIds.map((metaobjectId, i) => ({
        productId: product.id,
        metaobjectId,
        sortOrder: i,
      })),
    });

    // Gender facet for storefront
    let genderDef = await prisma.attributeDefinition.findUnique({
      where: { key: "gender" },
    });
    if (!genderDef) {
      genderDef = await prisma.attributeDefinition.create({
        data: {
          key: "gender",
          label: "Audience",
          multi: false,
          uiType: "SELECT",
          filterable: true,
          facetable: true,
          showOnPdp: true,
        },
      });
    }
    await prisma.productAttributeValue.deleteMany({
      where: { productId: product.id, definitionId: genderDef.id },
    });
    await prisma.productAttribute.deleteMany({
      where: { productId: product.id, definitionId: genderDef.id },
    });
    const attr = await prisma.productAttribute.create({
      data: {
        productId: product.id,
        definitionId: genderDef.id,
        valuesJson: ["Unisex"],
      },
    });
    await prisma.productAttributeValue.create({
      data: {
        productId: product.id,
        attributeId: attr.id,
        definitionId: genderDef.id,
        value: "Unisex",
      },
    });

    // Link to AW26 / SS25 collection if present
    const period = p.slug.startsWith("ss25") ? "SS25" : "AW26";
    const col = await prisma.collection.findFirst({
      where: { periodCode: period },
    });
    if (col) {
      await prisma.collectionProduct.upsert({
        where: {
          collectionId_productId: {
            collectionId: col.id,
            productId: product.id,
          },
        },
        create: {
          collectionId: col.id,
          productId: product.id,
          sortOrder: 50,
        },
        update: {},
      });
    }
  }

  console.log("Done — metaobjects + unisex one-size products.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
