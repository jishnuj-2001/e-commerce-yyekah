/**
 * Smoke: create product with auto-SKU + attributes → publish → public catalog → checkout mock path.
 * Run: npx ts-node -r tsconfig-paths/register scripts/catalog-e2e-smoke.ts
 * Or: npx tsx scripts/catalog-e2e-smoke.ts
 */
import { PrismaClient, ProductStatus } from '@prisma/client';

const prisma = new PrismaClient();
const API = process.env.API_URL || 'http://localhost:4000/api';

async function main() {
  const slug = `smoke-linen-${Date.now().toString(36)}`;
  console.log('1. Ensuring options…');
  await prisma.catalogOption.upsert({
    where: {
      type_label: { type: 'CATEGORY', label: 'Kurta Sets' },
    },
    create: { type: 'CATEGORY', label: 'Kurta Sets' },
    update: {},
  });
  await prisma.catalogOption.upsert({
    where: {
      type_label: { type: 'COLOR', label: 'Smoke Indigo' },
    },
    create: { type: 'COLOR', label: 'Smoke Indigo', hex: '#3D4F7C' },
    update: { hex: '#3D4F7C' },
  });
  await prisma.attributeDefinition.upsert({
    where: { key: 'fit' },
    create: { key: 'fit', label: 'Fit', multi: true },
    update: {},
  });
  const fit = await prisma.attributeDefinition.findUniqueOrThrow({
    where: { key: 'fit' },
  });

  console.log('2. Creating published product…');
  const product = await prisma.product.create({
    data: {
      slug,
      name: 'Smoke Test Linen Kurta',
      description: 'E2E smoke product',
      category: 'Kurta Sets',
      collection: 'Everyday',
      fabric: 'Handloom Linen',
      color: 'Smoke Indigo',
      badge: 'NEW',
      status: ProductStatus.PUBLISHED,
      pricePaise: 399900,
      images: {
        create: [
          {
            url: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=800&q=80',
            sortOrder: 0,
          },
        ],
      },
      variants: {
        create: [
          { sku: `YYK-SMOKE-${Date.now()}-M`, size: 'M', onHand: 3 },
          { sku: `YYK-SMOKE-${Date.now()}-L`, size: 'L', onHand: 2 },
        ],
      },
      attributes: {
        create: [
          {
            definitionId: fit.id,
            valuesJson: ['Relaxed', 'Regular'],
          },
        ],
      },
    },
    include: { variants: true },
  });

  console.log('3. Public catalog fetch…');
  const listRes = await fetch(`${API}/catalog/products`);
  if (!listRes.ok) throw new Error(`catalog list ${listRes.status}`);
  const list = (await listRes.json()) as { id: string; slug: string; attributes?: unknown[]; colorHex?: string }[];
  const found = list.find((p) => p.id === product.id || p.slug === slug);
  if (!found) throw new Error('Published product missing from public catalog');
  console.log('   found', found.slug, 'attrs', found.attributes, 'colorHex', found.colorHex);

  console.log('4. Shopper OTP + checkout…');
  const email = 'catalog-smoke@yyekah.test';
  const otpReq = await fetch(`${API}/auth/otp/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const otpBody = (await otpReq.json()) as {
    devHint?: string;
    testMode?: boolean;
  };
  const otpCode =
    process.env.OTP_DEV_CODE ||
    otpBody.devHint?.match(/\b(\d{6})\b/)?.[1] ||
    '';
  const verifyRes = await fetch(`${API}/auth/otp/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      code: otpCode,
    }),
  });
  const verifyBody = (await verifyRes.json()) as { accessToken?: string };
  if (!verifyRes.ok || !verifyBody.accessToken) {
    throw new Error(`OTP verify failed: ${JSON.stringify(verifyBody)}`);
  }

  const variant = product.variants[0];
  const checkout = await fetch(`${API}/checkout/session`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${verifyBody.accessToken}`,
    },
    body: JSON.stringify({
      email,
      phone: '9999999999',
      items: [
        { productId: product.id, size: variant.size, quantity: 1 },
      ],
      shipping: {
        name: 'Smoke Tester',
        line1: '1 Test Lane',
        city: 'Bengaluru',
        state: 'KA',
        pincode: '560001',
      },
    }),
  });
  if (!checkout.ok) {
    const err = await checkout.text();
    throw new Error(`checkout ${checkout.status}: ${err}`);
  }
  const session = await checkout.json();
  console.log(
    '   order',
    session.order?.orderNumber || session.orderNumber,
    'mockPaid',
    session.mockPaid,
  );

  // Cancel unpaid hold if Razorpay path left PENDING
  if (!session.mockPaid && session.order?.orderNumber) {
    await fetch(`${API}/payments/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderNumber: session.order.orderNumber,
        razorpayOrderId: session.razorpay?.orderId,
      }),
    }).catch(() => undefined);
  }

  console.log('5. Cleanup smoke product…');
  await prisma.product.delete({ where: { id: product.id } });
  console.log('OK catalog → publish → shop → checkout smoke passed');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
