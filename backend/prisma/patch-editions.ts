import {
  CollectionStatus,
  PrismaClient,
} from '@prisma/client';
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

async function upload(localAbs: string, key: string) {
  const s3 = new S3Client({ region: REGION });
  const body = fs.readFileSync(localAbs);
  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: body,
      ContentType: 'image/png',
    }),
  );
  return publicUrl(key);
}

async function main() {
  const assetRoot =
    'C:/Users/nandu/.cursor/projects/c-Users-nandu-OneDrive-Documents-yyekah-phase-1-e-commerce-yyekah/assets';

  const aw26Hero = await upload(
    path.join(assetRoot, 'edition-aw26-hero.png'),
    'collections/aw26/hero-editorial.png',
  );
  const ss25Hero = await upload(
    path.join(assetRoot, 'edition-ss25-hero.png'),
    'collections/ss25/hero-editorial.png',
  );
  const aw25Hero = await upload(
    path.join(assetRoot, 'edition-aw25-hero.png'),
    'collections/aw25/hero-editorial.png',
  );

  await prisma.collection.updateMany({
    data: { status: CollectionStatus.LIVE },
  });

  const editions = [
    {
      periodCode: 'AW26',
      slug: 'indigo-loom-aw26',
      title: 'Neelambari',
      subtitle:
        'नीलाम्बरी · garment of indigo — handwoven cloth, plant dye, measured stitch for early winter.',
      featuredOnHome: true,
      hero: aw26Hero,
      startsAt: new Date('2025-09-01'),
      endsAt: new Date('2026-02-28'),
      sections: [
        {
          type: 'hero',
          title: 'Neelambari',
          body: 'A winter edition shaped by loom and dye vat — limited pieces, made once.',
          imageUrl: aw26Hero,
          ctaLabel: 'Explore the edition',
          ctaHref: '/shop?collection=AW26',
          aspect: '21/9',
          height: 'tall',
          orientation: 'overlay',
          width: 'full',
          align: 'center',
          titleMode: 'text',
          titleInImage: true,
        },
        {
          type: 'editorial',
          title: 'Why this season',
          body: 'Neelambari means a garment of indigo. We spent months with weavers and dyers to settle on a palette that feels honest: deep indigo, chalk white, and thread that catches light without shouting. Every silhouette was cut for lasting wear, not a brief trend cycle.',
          imageUrl: aw26Hero,
        },
        {
          type: 'craft_story',
          title: 'Craft notes',
          body: 'Natural indigo baths · Handloom cotton and linen · Quiet embroidery at neck and cuff · No restocks once a size sells through',
        },
        {
          type: 'product_rail',
          title: 'From this edition',
          body: 'Select pieces available while stock remains.',
        },
        {
          type: 'quote',
          body: 'Fewer garments. Fuller intention.',
        },
      ],
    },
    {
      periodCode: 'SS25',
      slug: 'linen-hour-ss25',
      title: 'Vasanta',
      subtitle:
        'वसन्त · spring — sunlit linen and soft cotton; an earlier edition still open to browse.',
      featuredOnHome: false,
      hero: ss25Hero,
      startsAt: new Date('2025-02-01'),
      endsAt: new Date('2025-08-31'),
      sections: [
        {
          type: 'hero',
          title: 'Vasanta',
          body: 'An earlier summer edition — light cloth, open air, unhurried finishes.',
          imageUrl: ss25Hero,
          ctaLabel: 'Shop the edition',
          ctaHref: '/shop?collection=SS25',
        },
        {
          type: 'editorial',
          title: 'Still on the shelf',
          body: 'Vasanta stays listed so you can shop in-stock sizes or show interest on sold-through pieces.',
          imageUrl: ss25Hero,
        },
        {
          type: 'product_rail',
          title: 'Available now',
          body: 'In stock — add to bag. Sold through — show interest on the tile.',
        },
      ],
    },
    {
      periodCode: 'AW25',
      slug: 'madder-thread-aw25',
      title: 'Manjistha',
      subtitle:
        'मञ्जिष्ठा · madder — plant-dyed thread and cloth from a prior winter edition.',
      featuredOnHome: false,
      hero: aw25Hero,
      startsAt: new Date('2024-09-01'),
      endsAt: new Date('2025-01-31'),
      sections: [
        {
          type: 'hero',
          title: 'Manjistha',
          body: 'Block-printed colour and hand embroidery from a prior winter edition.',
          imageUrl: aw25Hero,
          ctaLabel: 'Shop the edition',
          ctaHref: '/shop?collection=AW25',
        },
        {
          type: 'editorial',
          title: 'Made once',
          body: 'Manjistha stays open — buy what is in stock, show interest when a size has sold through.',
          imageUrl: aw25Hero,
        },
        {
          type: 'product_rail',
          title: 'Available now',
          body: 'In stock — add to bag. Sold through — show interest on the tile.',
        },
      ],
    },
  ] as const;

  for (const ed of editions) {
    await prisma.collection.update({
      where: { periodCode: ed.periodCode },
      data: {
        slug: ed.slug,
        title: ed.title,
        subtitle: ed.subtitle,
        status: CollectionStatus.LIVE,
        featuredOnHome: ed.featuredOnHome,
        heroImageUrl: ed.hero,
        coverImageUrl: ed.hero,
        navLabel: ed.periodCode,
        startsAt: ed.startsAt,
        endsAt: ed.endsAt,
        lookJson: {
          accent: '#0A0A0A',
          background: '#FFFFFF',
          typography: 'Editorial',
          ctaLabel: ed.featuredOnHome
            ? 'Explore the edition'
            : 'Shop the edition',
          badgeStrip: ed.periodCode,
        },
        sectionsJson: ed.sections,
      },
    });
    console.log('updated', ed.periodCode, ed.title);
  }

  await prisma.storeSettings.update({
    where: { id: 'default' },
    data: {
      announcement: 'Complimentary delivery on orders above ₹1,000',
      brandAccent: '#0A0A0A',
      brandBackground: '#FFFFFF',
      aboutBody:
        'YYEKAH designs limited seasonal editions with Indian craft — handloom, natural dyes, and embroidery. When a piece sells through, it is not remade. We favour lasting garments over endless restocks.',
    },
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
