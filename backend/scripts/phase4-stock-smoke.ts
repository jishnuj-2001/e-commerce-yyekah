/**
 * Phase 4 stock smoke (mock pay / no Razorpay keys required).
 * Run: npx ts-node -r dotenv/config scripts/phase4-stock-smoke.ts
 */
import { PrismaClient, OrderStatus, ProductStatus } from '@prisma/client';

const prisma = new PrismaClient();
const API = process.env.API_URL || 'http://localhost:4000/api';

async function main() {
  const variant = await prisma.productVariant.findFirst({
    where: { product: { status: ProductStatus.PUBLISHED } },
    include: { product: true },
  });
  if (!variant) throw new Error('No published variant');

  const beforeOnHand = variant.onHand;
  const beforeReserved = variant.reserved;

  // Force a clean 1-unit available for race-ish reserve check
  await prisma.productVariant.update({
    where: { id: variant.id },
    data: { onHand: 1, reserved: 0 },
  });

  const orderNumber = `SMOKE-${Date.now()}`;
  const order = await prisma.order.create({
    data: {
      orderNumber,
      email: 'smoke@yyekah.test',
      status: OrderStatus.PENDING_PAYMENT,
      subtotalPaise: variant.product.pricePaise,
      shippingPaise: 0,
      discountPaise: 0,
      totalPaise: variant.product.pricePaise,
      currency: 'INR',
      shippingName: 'Smoke',
      shippingLine1: '1 Test St',
      shippingCity: 'Bengaluru',
      shippingState: 'KA',
      shippingPincode: '560001',
      razorpayOrderId: `order_smoke_${Date.now()}`,
      items: {
        create: [
          {
            productId: variant.productId,
            productName: variant.product.name,
            size: variant.size,
            quantity: 1,
            unitPaise: variant.product.pricePaise,
            variantId: variant.id,
          },
        ],
      },
    },
  });

  await prisma.productVariant.update({
    where: { id: variant.id },
    data: { reserved: 1 },
  });

  const cancelRes = await fetch(`${API}/payments/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orderNumber: order.orderNumber,
      razorpayOrderId: order.razorpayOrderId,
    }),
  });
  const cancelBody = await cancelRes.json();
  if (!cancelRes.ok || !cancelBody.ok) {
    throw new Error(`cancel failed: ${JSON.stringify(cancelBody)}`);
  }

  const afterCancel = await prisma.productVariant.findUniqueOrThrow({
    where: { id: variant.id },
  });
  const cancelled = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
  });

  if (afterCancel.reserved !== 0) {
    throw new Error(`expected reserved=0 after cancel, got ${afterCancel.reserved}`);
  }
  if (cancelled.status !== OrderStatus.CANCELLED) {
    throw new Error(`expected CANCELLED, got ${cancelled.status}`);
  }

  // Idempotent second cancel
  const cancel2 = await fetch(`${API}/payments/cancel`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderNumber: order.orderNumber }),
  });
  const cancel2Body = await cancel2.json();
  if (!cancel2.ok || !cancel2Body.alreadyCancelled) {
    throw new Error(`expected alreadyCancelled: ${JSON.stringify(cancel2Body)}`);
  }

  // TTL: stale PENDING_PAYMENT — sweep runs at start of authenticated checkout
  const staleNumber = `SMOKE-TTL-${Date.now()}`;
  const stale = await prisma.order.create({
    data: {
      orderNumber: staleNumber,
      email: 'smoke-ttl@yyekah.test',
      status: OrderStatus.PENDING_PAYMENT,
      subtotalPaise: 100,
      shippingPaise: 0,
      discountPaise: 0,
      totalPaise: 100,
      currency: 'INR',
      shippingName: 'TTL',
      shippingLine1: '1 Test',
      shippingCity: 'Bengaluru',
      shippingState: 'KA',
      shippingPincode: '560001',
      createdAt: new Date(Date.now() - 45 * 60 * 1000),
      items: {
        create: [
          {
            productId: variant.productId,
            productName: variant.product.name,
            size: variant.size,
            quantity: 1,
            unitPaise: 100,
            variantId: variant.id,
          },
        ],
      },
    },
  });
  await prisma.productVariant.update({
    where: { id: variant.id },
    data: { reserved: 1, onHand: 1 },
  });

  const otpReq = await fetch(`${API}/auth/otp/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'smoke-ttl@yyekah.test' }),
  });
  const otpBody = (await otpReq.json()) as { devHint?: string };
  const otpCode =
    process.env.OTP_DEV_CODE ||
    otpBody.devHint?.match(/\b(\d{6})\b/)?.[1] ||
    '';
  const verifyRes = await fetch(`${API}/auth/otp/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'smoke-ttl@yyekah.test',
      code: otpCode,
    }),
  });
  const verifyBody = (await verifyRes.json()) as { accessToken?: string };
  if (!verifyRes.ok || !verifyBody.accessToken) {
    throw new Error(`OTP verify failed: ${JSON.stringify(verifyBody)}`);
  }

  // Free an alternate size for the checkout trigger so we don't fight the TTL SKU
  const other = await prisma.productVariant.findFirst({
    where: {
      id: { not: variant.id },
      product: { status: ProductStatus.PUBLISHED },
      onHand: { gte: 1 },
    },
    include: { product: true },
  });
  if (!other) throw new Error('Need a second variant to trigger checkout sweep');

  const sessionRes = await fetch(`${API}/checkout/session`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${verifyBody.accessToken}`,
    },
    body: JSON.stringify({
      items: [
        {
          productId: other.productId,
          size: other.size,
          quantity: 1,
        },
      ],
      email: 'smoke-ttl@yyekah.test',
      shipping: {
        name: 'TTL',
        line1: '1 Test',
        city: 'Bengaluru',
        state: 'KA',
        pincode: '560001',
      },
    }),
  });
  if (!sessionRes.ok) {
    throw new Error(`checkout to trigger TTL failed: ${await sessionRes.text()}`);
  }

  await new Promise((r) => setTimeout(r, 300));
  const staleAfter = await prisma.order.findUniqueOrThrow({ where: { id: stale.id } });
  const vAfterTtl = await prisma.productVariant.findUniqueOrThrow({
    where: { id: variant.id },
  });

  if (staleAfter.status !== OrderStatus.CANCELLED) {
    throw new Error(
      `TTL sweep failed, status=${staleAfter.status} createdAt=${staleAfter.createdAt.toISOString()}`,
    );
  }
  if (vAfterTtl.reserved !== 0) {
    throw new Error(`TTL expected reserved=0, got ${vAfterTtl.reserved}`);
  }

  // Restore variant stock roughly
  await prisma.productVariant.update({
    where: { id: variant.id },
    data: { onHand: Math.max(beforeOnHand, 5), reserved: beforeReserved },
  });

  console.log('OK phase4-stock-smoke: cancel + idempotent + TTL sweep');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
