import { PrismaClient } from '@prisma/client';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config({ path: path.join(__dirname, '../.env') });

const prisma = new PrismaClient();
const REGION = process.env.AWS_REGION || 'ap-south-1';
const BUCKET = process.env.MEDIA_BUCKET || '';
const CDN = process.env.MEDIA_CDN_DOMAIN || '';

function publicUrl(key: string) {
  return CDN
    ? `https://${CDN}/${key}`
    : `https://${BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
}

async function main() {
  const asset =
    'C:/Users/nandu/.cursor/projects/c-Users-nandu-OneDrive-Documents-yyekah-phase-1-e-commerce-yyekah/assets/lookbook-group-aw26.png';
  if (fs.existsSync(asset) && BUCKET) {
    const s3 = new S3Client({ region: REGION });
    const key = 'collections/aw26/lookbook-group.png';
    await s3.send(
      new PutObjectCommand({
        Bucket: BUCKET,
        Key: key,
        Body: fs.readFileSync(asset),
        ContentType: 'image/png',
      }),
    );
    const url = publicUrl(key);
    const aw26 = await prisma.collection.findFirst({
      where: { periodCode: 'AW26' },
    });
    if (aw26) {
      const sections = Array.isArray(aw26.sectionsJson)
        ? (aw26.sectionsJson as Record<string, unknown>[])
        : [];
      const withoutHero = sections.filter((s) => s.type !== 'hero');
      const next = [
        {
          type: 'lookbook',
          title: 'Worn together',
          body: 'The edition as a whole — indigo, linen, and quiet embroidery in one frame.',
          imageUrl: url,
        },
        ...withoutHero,
        {
          type: 'editorial',
          title: 'From loom to lasting wear',
          body: 'Each piece is cut for daily life: breathable cloth, measured embroidery, and finishes that soften rather than fray. We produce once per season — when a size sells through, it stays gone.',
          imageUrl: url,
        },
        {
          type: 'craft_story',
          title: 'Materials we stand by',
          body: 'Plant indigo and mineral baths\nHandloom cotton and linen\nHand embroidery at neck and cuff\nNo restocks of sold-out sizes',
        },
      ];
      await prisma.collection.update({
        where: { id: aw26.id },
        data: {
          heroImageUrl: url,
          coverImageUrl: url,
          sectionsJson: next,
        },
      });
      console.log('AW26 lookbook updated', url);
    }
  }

  const byPeriod: Record<string, { id: string; category: string; slug: string }[]> =
    {};
  const products = await prisma.product.findMany({
    where: { status: 'PUBLISHED' },
    select: { id: true, category: true, collection: true, slug: true },
  });
  for (const p of products) {
    const key = p.collection || 'other';
    if (!byPeriod[key]) byPeriod[key] = [];
    byPeriod[key].push({
      id: p.id,
      category: p.category || '',
      slug: p.slug,
    });
  }

  for (const group of Object.values(byPeriod)) {
    const accessories = group.filter((p) =>
      /access|stole|scarf|bag|shoe|footwear/i.test(
        `${p.category} ${p.slug}`,
      ),
    );
    const bottoms = group.filter((p) =>
      /bottom|trouser|skirt|pant|palazzo/i.test(`${p.category} ${p.slug}`),
    );
    const tops = group.filter(
      (p) =>
        !accessories.includes(p) &&
        !bottoms.includes(p),
    );

    for (const p of tops) {
      const look: string[] = [];
      for (const b of bottoms) {
        if (b.id !== p.id && look.length < 2) look.push(b.id);
      }
      for (const a of accessories) {
        if (a.id !== p.id && look.length < 3) look.push(a.id);
      }
      for (const o of group) {
        if (o.id !== p.id && !look.includes(o.id) && look.length < 3) {
          look.push(o.id);
        }
      }
      if (look.length) {
        await prisma.product.update({
          where: { id: p.id },
          data: { lookProductIds: look },
        });
      }
    }
    for (const p of [...bottoms, ...accessories]) {
      const look = tops
        .filter((t) => t.id !== p.id)
        .slice(0, 3)
        .map((t) => t.id);
      if (look.length) {
        await prisma.product.update({
          where: { id: p.id },
          data: { lookProductIds: look },
        });
      }
    }
  }

  const withLook = await prisma.product.count({
    where: { lookProductIds: { not: null } },
  });
  console.log('products with lookProductIds', withLook);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
