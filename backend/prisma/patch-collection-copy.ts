/**
 * Replace legacy "shop remaining…" edition copy in Collection rows.
 * Run: npx ts-node prisma/patch-collection-copy.ts
 */
import { Prisma, PrismaClient } from '@prisma/client';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config({ path: path.join(__dirname, '../.env') });

const prisma = new PrismaClient();

function normalizeCta(label: string | null | undefined): string | null {
  if (!label?.trim()) return null;
  const lower = label.trim().toLowerCase();
  if (
    lower.includes('remaining') ||
    lower.includes('remain') ||
    lower === 'shop the drop'
  ) {
    return 'Shop the edition';
  }
  return label.trim();
}

function patchSections(sections: unknown): unknown {
  if (!Array.isArray(sections)) return sections;
  return sections.map((s) => {
    if (!s || typeof s !== 'object') return s;
    const row = { ...s } as Record<string, unknown>;
    if (typeof row.ctaLabel === 'string') {
      const next = normalizeCta(row.ctaLabel);
      if (next) row.ctaLabel = next;
    }
    if (typeof row.body === 'string' && row.body.toLowerCase().includes('remaining')) {
      row.body = row.body
        .replace(/shop remaining sizes?/gi, 'shop in-stock sizes')
        .replace(/remaining sizes only/gi, 'sold-through sizes — show interest')
        .replace(/what remains/gi, 'what is in stock')
        .replace(/buy what remains/gi, 'add to bag when in stock');
    }
    return row;
  });
}

async function main() {
  const rows = await prisma.collection.findMany();
  let updated = 0;
  for (const row of rows) {
    const look =
      row.lookJson && typeof row.lookJson === 'object'
        ? { ...(row.lookJson as Record<string, unknown>) }
        : {};
    const lookCta =
      typeof look.ctaLabel === 'string'
        ? normalizeCta(look.ctaLabel)
        : null;
    const sections = patchSections(row.sectionsJson);
    const subtitle =
      row.subtitle?.replace(/remaining sizes? still available/gi, 'still open to browse') ??
      row.subtitle;

    if (
      lookCta !== (look.ctaLabel as string | undefined) ||
      sections !== row.sectionsJson ||
      subtitle !== row.subtitle
    ) {
      if (lookCta) look.ctaLabel = lookCta;
      await prisma.collection.update({
        where: { id: row.id },
        data: {
          subtitle,
          lookJson: look as Prisma.InputJsonValue,
          sectionsJson: sections as Prisma.InputJsonValue,
        },
      });
      updated++;
      console.log('patched', row.periodCode || row.slug);
    }
  }
  console.log(`Done — ${updated} collection(s) updated`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
