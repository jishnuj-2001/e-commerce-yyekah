/**
 * Smoke: product editor Phase 0 save path (images-before-publish, omit modelLinks wipe, variant delete).
 * Usage: npx ts-node --transpile-only scripts/smoke-product-editor.ts
 */
import { NestFactory } from '@nestjs/core';
import { ProductStatus } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { AdminCatalogService } from '../src/modules/catalog/admin-catalog.service';
import { PrismaService } from '../src/common/prisma/prisma.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const catalog = app.get(AdminCatalogService);
  const prisma = app.get(PrismaService);

  const slug = `smoke-editor-${Date.now()}`;
  const created = await catalog.create({
    name: 'Smoke Editor Product',
    slug,
    description: 'Phase 0 smoke',
    category: 'Kurta',
    status: ProductStatus.DRAFT,
    pricePaise: 199900,
    gstRateBps: 500,
    isOriginal: true,
    images: [{ url: 'https://example.com/a.jpg', sortOrder: 0 }],
    variants: [{ size: 'M', onHand: 0 }],
    modelLinks: [],
    badgeIds: [],
    attributes: [],
  } as Parameters<AdminCatalogService['create']>[0]);

  const productId = created.id;
  console.log('created', productId);

  // Attach a model profile link if any profile exists
  const profile = await prisma.modelProfile.findFirst();
  if (profile) {
    await catalog.update(productId, {
      modelLinks: [
        { modelId: profile.id, wearingSize: 'M', sortOrder: 0 },
      ],
    } as Parameters<AdminCatalogService['update']>[1]);
    // Update without modelLinks must preserve
    await catalog.update(productId, {
      name: 'Smoke Editor Product v2',
    } as Parameters<AdminCatalogService['update']>[1]);
    const after = await prisma.productModel.count({ where: { productId } });
    if (after !== 1) {
      throw new Error(`modelLinks wiped: expected 1 got ${after}`);
    }
    console.log('omit modelLinks preserves links OK');
  } else {
    console.log('skip modelLinks check (no ModelProfile)');
  }

  // Images before publish
  await catalog.setImages(productId, [
    { url: 'https://example.com/b.jpg', sortOrder: 0 },
  ]);
  await catalog.update(productId, {
    status: ProductStatus.PUBLISHED,
  } as Parameters<AdminCatalogService['update']>[1]);
  console.log('publish after images OK');

  // Add second variant then delete it
  const v2 = await catalog.upsertVariant(productId, { size: 'L' });
  await catalog.deleteVariant(productId, v2.id);
  const variants = await prisma.productVariant.findMany({ where: { productId } });
  if (variants.length !== 1 || variants[0].size !== 'M') {
    throw new Error(`variant delete failed: ${JSON.stringify(variants)}`);
  }
  console.log('variant delete OK');

  // Clear images on draft only
  await catalog.update(productId, {
    status: ProductStatus.DRAFT,
  } as Parameters<AdminCatalogService['update']>[1]);
  await catalog.setImages(productId, []);
  const imgs = await prisma.productImage.count({ where: { productId } });
  if (imgs !== 0) throw new Error('clear images on draft failed');
  console.log('clear images on draft OK');

  await catalog.hardDelete(productId);
  console.log('smoke-product-editor PASS');
  await app.close();
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
