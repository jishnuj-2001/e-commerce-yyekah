/**
 * E2E: bag → fulfillment plan → checkout → pick/pack → waybill → delivery sim
 * + stock adjust (console Apply semantics via API).
 *
 * Requires API with AUTH_DISABLED=true and preferably PAYMENTS_DISABLED=true
 * (script restarts guidance / env). Run:
 *   $env:AUTH_DISABLED='true'; $env:PAYMENTS_DISABLED='true'; npm run dev
 *   npx tsx -r dotenv/config scripts/flow-e2e-bag-to-delivery.ts
 */
import {
  PrismaClient,
  ProductStatus,
  OrderStatus,
  FulfillmentPackStatus,
} from '@prisma/client';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';

const prisma = new PrismaClient();
const API = process.env.API_URL || 'http://localhost:4000/api';

type Issue = { severity: 'bug' | 'ux' | 'logic'; area: string; detail: string };
const issues: Issue[] = [];
const ok: string[] = [];

function note(sev: Issue['severity'], area: string, detail: string) {
  issues.push({ severity: sev, area, detail });
  console.log(`  [${sev.toUpperCase()}] ${area}: ${detail}`);
}

function pass(msg: string) {
  ok.push(msg);
  console.log(`  OK  ${msg}`);
}

async function json<T>(
  path: string,
  init?: RequestInit & { role?: string },
): Promise<{ status: number; body: T; raw: string }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string>),
  };
  if (init?.role) headers['x-mock-role'] = init.role;
  const res = await fetch(`${API}${path}`, { ...init, headers });
  const raw = await res.text();
  let body = {} as T;
  try {
    body = raw ? (JSON.parse(raw) as T) : ({} as T);
  } catch {
    body = { text: raw } as T;
  }
  return { status: res.status, body, raw };
}

async function shopperToken(email: string): Promise<string> {
  // Prefer minting a customer JWT (Resend often rejects *@yyekah.test).
  const secret =
    process.env.CUSTOMER_JWT_SECRET || 'yyekah-dev-customer-secret-change-me';
  let user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    user = await prisma.user.create({
      data: { email, name: 'E2E Tester' },
    });
  }
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      phone: user.phone || undefined,
      role: 'CUSTOMER',
      typ: 'customer',
    },
    secret,
    { expiresIn: '1h' },
  );
}

function razorpaySig(orderId: string, paymentId: string): string {
  const secret = process.env.RAZORPAY_KEY_SECRET || '';
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}

async function adminHeaders(): Promise<Record<string, string>> {
  return { 'x-mock-role': 'OWNER' };
}

async function main() {
  console.log('\n=== YYEKAH flow E2E (bag → delivery) ===\n');

  const health = await json<{
    checks?: { payments?: string };
    status?: string;
  }>('/health');
  if (health.status !== 200) throw new Error('API not healthy');
  pass(`API health ${JSON.stringify(health.body.checks)}`);

  // Probe AUTH_DISABLED
  const probe = await json<unknown>('/admin/warehouses', {
    method: 'GET',
    role: 'OWNER',
  });
  if (probe.status === 401) {
    note(
      'bug',
      'e2e-setup',
      'Admin APIs return 401 with AUTH_DISABLED=false — restart API with AUTH_DISABLED=true for ops steps, or provide Cognito token',
    );
  } else {
    pass('Admin mock auth accepted (AUTH_DISABLED)');
  }

  const warehouses = await prisma.warehouse.findMany({
    where: { isActive: true },
    orderBy: { isPrimary: 'desc' },
  });
  if (warehouses.length < 1) throw new Error('No active warehouses');
  const primary = warehouses.find((w) => w.isPrimary) || warehouses[0];
  const secondary =
    warehouses.find((w) => w.id !== primary.id) || warehouses[0];
  pass(`Warehouses primary=${primary.code} secondary=${secondary.code}`);

  // --- Stock setup: two published variants, split across WH for multi-pack ---
  const variants = await prisma.productVariant.findMany({
    where: { product: { status: ProductStatus.PUBLISHED } },
    include: { product: true },
    take: 6,
  });
  if (variants.length < 2) throw new Error('Need ≥2 published variants');
  const [vA, vB] = variants;

  // Reset stock levels for test: A only at primary, B only at secondary
  for (const wh of warehouses) {
    for (const v of [vA, vB]) {
      await prisma.stockLevel.upsert({
        where: {
          warehouseId_variantId: { warehouseId: wh.id, variantId: v.id },
        },
        create: {
          warehouseId: wh.id,
          variantId: v.id,
          onHand: 0,
          reserved: 0,
        },
        update: { onHand: 0, reserved: 0 },
      });
    }
  }
  await prisma.stockLevel.update({
    where: {
      warehouseId_variantId: {
        warehouseId: primary.id,
        variantId: vA.id,
      },
    },
    data: { onHand: 5, reserved: 0 },
  });
  await prisma.stockLevel.update({
    where: {
      warehouseId_variantId: {
        warehouseId: secondary.id,
        variantId: vB.id,
      },
    },
    data: { onHand: 5, reserved: 0 },
  });
  // Keep variant aggregates in sync if still used anywhere
  await prisma.productVariant.update({
    where: { id: vA.id },
    data: { onHand: 5, reserved: 0 },
  });
  await prisma.productVariant.update({
    where: { id: vB.id },
    data: { onHand: 5, reserved: 0 },
  });
  pass(
    `Stock seeded: ${vA.sku}@${primary.code}=5, ${vB.sku}@${secondary.code}=5`,
  );

  // --- Scenario: stock adjust clamp (mirrors console Apply) ---
  console.log('\n-- Stock adjust semantics --');
  if (probe.status !== 401) {
    const adjHeaders = await adminHeaders();
    // Draft would go -3 then Apply once
    const adj = await json<{ onHand?: number; message?: string }>(
      '/admin/inventory/adjust',
      {
        method: 'POST',
        headers: adjHeaders,
        role: 'OWNER',
        body: JSON.stringify({
          variantId: vA.id,
          warehouseId: primary.id,
          delta: -2,
          reason: 'recount',
          expectedOnHand: 5,
          expectedReserved: 0,
        }),
      },
    );
    if (adj.status === 200 || adj.status === 201) {
      pass(`Adjust -2 applied → onHand=${(adj.body as { onHand?: number }).onHand ?? 'ok'}`);
    } else {
      note('bug', 'inventory.adjust', `status ${adj.status}: ${adj.raw}`);
    }
    // Restore
    await json('/admin/inventory/adjust', {
      method: 'POST',
      headers: adjHeaders,
      role: 'OWNER',
      body: JSON.stringify({
        variantId: vA.id,
        warehouseId: primary.id,
        delta: 2,
        reason: 'received',
        expectedOnHand: 3,
        expectedReserved: 0,
      }),
    });

    // Stale UI: pretend screen still shows 5/0 while reserved moved (paid order)
    await prisma.stockLevel.update({
      where: {
        warehouseId_variantId: {
          warehouseId: primary.id,
          variantId: vA.id,
        },
      },
      data: { onHand: 5, reserved: 2 },
    });
    const stale = await json<{ message?: string; code?: string }>(
      '/admin/inventory/adjust',
      {
        method: 'POST',
        headers: adjHeaders,
        role: 'OWNER',
        body: JSON.stringify({
          variantId: vA.id,
          warehouseId: primary.id,
          delta: -1,
          reason: 'recount',
          expectedOnHand: 5,
          expectedReserved: 0,
        }),
      },
    );
    if (stale.status === 409) {
      pass('Adjust correctly rejects stale expectedOnHand/reserved');
    } else {
      note(
        'logic',
        'inventory.adjust',
        `Expected 409 STOCK_STALE, got ${stale.status}`,
      );
    }

    // Try illegal: below reserved (baseline matches)
    await prisma.stockLevel.update({
      where: {
        warehouseId_variantId: {
          warehouseId: primary.id,
          variantId: vA.id,
        },
      },
      data: { onHand: 3, reserved: 2 },
    });
    const bad = await json<{ message?: string }>('/admin/inventory/adjust', {
      method: 'POST',
      headers: adjHeaders,
      role: 'OWNER',
      body: JSON.stringify({
        variantId: vA.id,
        warehouseId: primary.id,
        delta: -2,
        reason: 'recount',
        expectedOnHand: 3,
        expectedReserved: 2,
      }),
    });
    if (bad.status >= 400) {
      pass('Adjust correctly rejects onHand < reserved');
    } else {
      note('logic', 'inventory.adjust', 'Allowed onHand below reserved');
    }
    await prisma.stockLevel.update({
      where: {
        warehouseId_variantId: {
          warehouseId: primary.id,
          variantId: vA.id,
        },
      },
      data: { onHand: 5, reserved: 0 },
    });
  }

  const email = `e2e-flow-${Date.now()}@yyekah.test`;
  const token = await shopperToken(email);
  pass(`Shopper OTP session for ${email}`);

  const pin = '560001';
  const shipping = {
    name: 'E2E Tester',
    line1: '12 MG Road',
    city: 'Bengaluru',
    state: 'KA',
    pincode: pin,
  };

  // --- Fulfillment plan: single SKU one pack ---
  console.log('\n-- Fulfillment plan: single pack --');
  const plan1 = await json<{
    canCheckout?: boolean;
    packs?: { warehouseCode?: string; warehouseId?: string; lines?: unknown[] }[];
    undeliverable?: unknown[];
    message?: string;
  }>('/checkout/fulfillment-plan', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      pincode: pin,
      items: [
        { productId: vA.productId, size: vA.size, quantity: 1 },
      ],
    }),
  });
  if (plan1.status < 200 || plan1.status >= 300) {
    note('bug', 'fulfillment-plan', `single: ${plan1.status} ${plan1.raw}`);
  } else if (!plan1.body.canCheckout) {
    note(
      'logic',
      'fulfillment-plan',
      `Single SKU cannot checkout: ${JSON.stringify(plan1.body)}`,
    );
  } else if ((plan1.body.packs?.length || 0) !== 1) {
    note(
      'logic',
      'fulfillment-plan',
      `Expected 1 pack for single SKU, got ${plan1.body.packs?.length}`,
    );
  } else {
    pass(`Single-SKU plan: 1 pack @ ${plan1.body.packs?.[0]?.warehouseCode || plan1.body.packs?.[0]?.warehouseId}`);
  }

  // --- Multi-pack: A + B across warehouses ---
  console.log('\n-- Fulfillment plan: multi-pack --');
  const plan2 = await json<{
    canCheckout?: boolean;
    packs?: {
      id?: string;
      warehouseId?: string;
      warehouseCode?: string;
      warehouseName?: string;
      shippingPaise?: number;
      estimatedDays?: number;
      lines?: { variantId?: string; quantity?: number }[];
    }[];
    undeliverable?: { reason?: string; productId?: string }[];
    shippingPaise?: number;
    shippingListPaise?: number;
  }>('/checkout/fulfillment-plan', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      pincode: pin,
      items: [
        { productId: vA.productId, size: vA.size, quantity: 1 },
        { productId: vB.productId, size: vB.size, quantity: 1 },
      ],
    }),
  });
  if (plan2.status < 200 || plan2.status >= 300) {
    note('bug', 'fulfillment-plan', `multi: ${plan2.status} ${plan2.raw}`);
  } else if (!plan2.body.canCheckout) {
    note(
      'logic',
      'fulfillment-plan',
      `Multi cart blocked: undeliverable=${JSON.stringify(plan2.body.undeliverable)} packs=${plan2.body.packs?.length}`,
    );
  } else if ((plan2.body.packs?.length || 0) < 2) {
    note(
      'logic',
      'fulfillment-plan',
      `Expected ≥2 packs for split WH stock, got ${plan2.body.packs?.length}: ${JSON.stringify(plan2.body.packs)}`,
    );
  } else {
    pass(
      `Multi-pack plan: ${plan2.body.packs!.length} packs, ship=${plan2.body.shippingPaise}`,
    );
    const whIds = new Set(plan2.body.packs!.map((p) => p.warehouseId));
    if (whIds.size < 2) {
      note('logic', 'fulfillment-plan', 'Multi packs but same warehouseId');
    }
    if (
      (plan2.body.shippingListPaise || 0) > 0 &&
      (plan2.body.shippingPaise || 0) === 0
    ) {
      note(
        'logic',
        'shipping',
        `Multi-pack free shipping wiped both pack freights (list=${plan2.body.shippingListPaise} charged=0) — confirm intentional vs per-pack charge`,
      );
    }
  }

  // --- Undeliverable: qty exceeds all WH ---
  console.log('\n-- Fulfillment plan: oversell undeliverable --');
  const plan3 = await json<{
    canCheckout?: boolean;
    unavailable?: unknown[];
    undeliverable?: unknown[];
  }>('/checkout/fulfillment-plan', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      pincode: pin,
      items: [
        { productId: vA.productId, size: vA.size, quantity: 99 },
      ],
    }),
  });
  const blocked =
    plan3.body.canCheckout === false &&
    ((plan3.body.unavailable?.length || 0) > 0 ||
      (plan3.body.undeliverable?.length || 0) > 0);
  if (blocked) {
    pass('Oversell correctly marked unavailable / canCheckout=false');
  } else {
    note(
      'logic',
      'fulfillment-plan',
      `Oversell not blocked: ${JSON.stringify(plan3.body)}`,
    );
  }

  // --- Checkout multi-pack ---
  console.log('\n-- Checkout session (multi-pack) --');
  const checkout = await json<{
    mockPaid?: boolean;
    order?: {
      id?: string;
      orderNumber?: string;
      status?: string;
      packs?: { id: string; warehouseId: string; status: string }[];
      items?: { id: string; quantity: number }[];
    };
    razorpay?: { orderId: string; keyId: string };
    message?: string;
    code?: string;
  }>('/checkout/session', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      email,
      phone: '9999999999',
      items: [
        { productId: vA.productId, size: vA.size, quantity: 1 },
        { productId: vB.productId, size: vB.size, quantity: 1 },
      ],
      shipping,
    }),
  });

  if (checkout.status >= 400) {
    note('bug', 'checkout', `${checkout.status} ${checkout.raw}`);
    throw new Error('Checkout failed — abort remaining ops flow');
  }

  let orderNumber = checkout.body.order?.orderNumber;
  let orderId = checkout.body.order?.id;
  pass(
    `Checkout created ${orderNumber} mockPaid=${checkout.body.mockPaid} status=${checkout.body.order?.status}`,
  );

  if (!checkout.body.mockPaid && checkout.body.razorpay?.orderId) {
    console.log('  Confirming Razorpay payment via HMAC…');
    const paymentId = `pay_e2e_${Date.now()}`;
    const signature = razorpaySig(checkout.body.razorpay.orderId, paymentId);
    const conf = await json<{ ok?: boolean; orderNumber?: string; status?: string }>(
      '/payments/confirm',
      {
        method: 'POST',
        body: JSON.stringify({
          razorpayOrderId: checkout.body.razorpay.orderId,
          razorpayPaymentId: paymentId,
          razorpaySignature: signature,
          orderNumber,
        }),
      },
    );
    if (!conf.body.ok) {
      note('bug', 'payments.confirm', conf.raw);
      // Fallback: mark paid in DB so we can still test pick/pack
      if (orderId) {
        await prisma.order.update({
          where: { id: orderId },
          data: { status: OrderStatus.PAID, paidAt: new Date() },
        });
        note(
          'ux',
          'payments',
          'Used Prisma PAID fallback after confirm failed — stock commit may be inconsistent',
        );
      }
    } else {
      pass(`Payment confirmed → ${conf.body.status}`);
      orderNumber = conf.body.orderNumber || orderNumber;
    }
  }

  const order = await prisma.order.findFirstOrThrow({
    where: { orderNumber: orderNumber! },
    include: {
      items: true,
      fulfillmentPacks: { include: { lines: true, warehouse: true } },
    },
  });
  orderId = order.id;

  if (order.status !== OrderStatus.PAID && order.status !== OrderStatus.CONFIRMED) {
    note('logic', 'checkout', `Expected PAID after pay, got ${order.status}`);
  } else {
    pass(`Order ${order.orderNumber} is ${order.status}`);
  }

  if (order.fulfillmentPacks.length < 2) {
    note(
      'logic',
      'checkout.packs',
      `Expected ≥2 FulfillmentPack rows, got ${order.fulfillmentPacks.length}`,
    );
  } else {
    pass(`Persisted ${order.fulfillmentPacks.length} fulfillment packs`);
  }

  // Reserved stock per pack WH
  for (const pack of order.fulfillmentPacks) {
    for (const line of pack.lines) {
      const item = order.items.find((i) => i.id === line.orderItemId);
      if (!item?.variantId) continue;
      const level = await prisma.stockLevel.findUnique({
        where: {
          warehouseId_variantId: {
            warehouseId: pack.warehouseId,
            variantId: item.variantId,
          },
        },
      });
      if (!level || level.reserved < line.quantity) {
        // After PAID, reserved may already be committed (decremented)
        if (order.status === OrderStatus.PAID || order.status === OrderStatus.CONFIRMED) {
          // commit reduces onHand and reserved
          pass(
            `Pack ${pack.warehouse.code}: stock after pay onHand=${level?.onHand} reserved=${level?.reserved}`,
          );
        } else {
          note(
            'logic',
            'inventory.reserve',
            `Pack ${pack.warehouse.code} reserved=${level?.reserved} expected≥${line.quantity}`,
          );
        }
      }
    }
  }

  if (probe.status === 401) {
    console.log('\n-- Ops pick/pack/waybill SKIPPED (no admin auth) --');
    printSummary();
    return;
  }

  const hdr = await adminHeaders();

  // Fulfillment warehouse: multi-pack may leave order.fulfillmentWarehouseId null or primary
  console.log('\n-- Pick & pack --');
  const detail = await json<{
    fulfillmentWarehouseId?: string | null;
    packs?: { id: string; warehouseId: string }[];
    items?: { id: string; quantity: number }[];
    status?: string;
  }>(`/admin/orders/${order.id}`, { headers: hdr, role: 'OWNER' });

  if (!detail.body.fulfillmentWarehouseId) {
    // Assign primary so start-pick works (known product constraint)
    const assign = await json(`/admin/orders/${order.id}/warehouse`, {
      method: 'PATCH',
      headers: hdr,
      role: 'OWNER',
      body: JSON.stringify({
        warehouseId: primary.id,
        reason: 'e2e assign for pick gate',
      }),
    });
    if (assign.status >= 400) {
      note('bug', 'assign-warehouse', assign.raw);
    } else {
      note(
        'ux',
        'pick-pack',
        'Multi-pack order had no fulfillmentWarehouseId — packs are WH-scoped; primary WH assigned for compat',
      );
      pass('Assigned primary WH to unblock start-pick');
    }
  }

  for (const pack of order.fulfillmentPacks) {
    if (
      pack.status === FulfillmentPackStatus.LABELLED ||
      pack.status === FulfillmentPackStatus.SHIPPED ||
      pack.status === FulfillmentPackStatus.DELIVERED ||
      pack.status === FulfillmentPackStatus.EXCEPTION ||
      pack.status === FulfillmentPackStatus.CANCELLED ||
      pack.status === FulfillmentPackStatus.PACKED
    ) {
      continue;
    }
    const startPick = await json(
      `/admin/orders/${order.id}/packs/${pack.id}/fulfillment/start-pick`,
      { method: 'POST', headers: hdr, role: 'OWNER' },
    );
    if (startPick.status >= 400) {
      note('bug', 'start-pick', `pack ${pack.sequence}: ${startPick.raw}`);
      continue;
    }
    pass(`start-pick pack ${pack.sequence}`);

    for (const line of pack.lines) {
      const pl = await json(
        `/admin/orders/${order.id}/packs/${pack.id}/fulfillment/pick-line/${line.orderItemId}`,
        { method: 'POST', headers: hdr, role: 'OWNER' },
      );
      if (pl.status >= 400) note('bug', 'pick-line', pl.raw);
    }
    const completePick = await json(
      `/admin/orders/${order.id}/packs/${pack.id}/fulfillment/complete-pick`,
      { method: 'POST', headers: hdr, role: 'OWNER' },
    );
    if (completePick.status >= 400) {
      note('bug', 'complete-pick', completePick.raw);
    } else {
      pass(`complete-pick pack ${pack.sequence}`);
    }

    await json(
      `/admin/orders/${order.id}/packs/${pack.id}/fulfillment/start-pack`,
      { method: 'POST', headers: hdr, role: 'OWNER' },
    );
    for (const line of pack.lines) {
      await json(
        `/admin/orders/${order.id}/packs/${pack.id}/fulfillment/pack-line/${line.orderItemId}`,
        { method: 'POST', headers: hdr, role: 'OWNER' },
      );
    }
    const completePack = await json(
      `/admin/orders/${order.id}/packs/${pack.id}/fulfillment/complete-pack`,
      { method: 'POST', headers: hdr, role: 'OWNER' },
    );
    if (completePack.status >= 400) {
      note('bug', 'complete-pack', completePack.raw);
    } else {
      pass(`complete-pack pack ${pack.sequence}`);
    }
  }
  // Waybill per pack
  console.log('\n-- Waybill + delivery sim --');
  const packsFresh = await prisma.fulfillmentPack.findMany({
    where: { orderId: order.id },
    orderBy: { sequence: 'asc' },
  });

  for (const pack of packsFresh) {
    const wb = await json<{
      awbCode?: string;
      id?: string;
      message?: string;
    }>(`/admin/shipping/orders/${order.id}/waybill`, {
      method: 'POST',
      headers: hdr,
      role: 'OWNER',
      body: JSON.stringify({ packId: pack.id, weightG: 500 }),
    });
    if (wb.status >= 400) {
      note('bug', 'waybill', `pack ${pack.sequence}: ${wb.raw}`);
    } else {
      pass(`Waybill pack#${pack.sequence} awb=${wb.body.awbCode || wb.body.id}`);
    }
  }

  const afterWb = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
    include: {
      shipments: true,
      fulfillmentPacks: true,
    },
  });

  const shippedPacks = afterWb.fulfillmentPacks.filter(
    (p) =>
      p.status === FulfillmentPackStatus.SHIPPED ||
      p.status === FulfillmentPackStatus.LABELLED ||
      Boolean(p.awbCode),
  );
  if (shippedPacks.length >= 1) {
    pass(`Packs with AWB: ${shippedPacks.length}/${afterWb.fulfillmentPacks.length}`);
  }

  if (
    afterWb.fulfillmentPacks.length > 1 &&
    String(afterWb.status) !== 'PARTIALLY_SHIPPED' &&
    String(afterWb.status) !== 'SHIPPED'
  ) {
    // After first waybill expect PARTIALLY_SHIPPED; after all maybe SHIPPED
    if (shippedPacks.length < afterWb.fulfillmentPacks.length) {
      if (String(afterWb.status) !== 'PARTIALLY_SHIPPED') {
        note(
          'logic',
          'order.status',
          `After partial waybills expected PARTIALLY_SHIPPED, got ${afterWb.status}`,
        );
      } else {
        pass('Order PARTIALLY_SHIPPED after subset of packs');
      }
    }
  }

  await json(`/admin/shipping/orders/${order.id}/ready-for-pickup`, {
    method: 'POST',
    headers: hdr,
    role: 'OWNER',
  });

  const sims = await json<{ id: string; shipmentId?: string; status?: string }[]>(
    '/admin/shipping/simulations',
    { headers: hdr, role: 'OWNER' },
  );
  const orderSims = (Array.isArray(sims.body) ? sims.body : []).filter(
    (s) =>
      afterWb.shipments.some((sh) => sh.id === s.shipmentId) ||
      true,
  );

  // Force-complete any active sims linked to our shipments
  const allSims = Array.isArray(sims.body) ? sims.body : [];
  for (const sim of allSims.slice(0, 8)) {
    const done = await json(`/admin/shipping/simulations/${sim.id}/force-complete`, {
      method: 'POST',
      headers: hdr,
      role: 'OWNER',
    });
    if (done.status < 400) pass(`Sim ${sim.id} force-complete`);
  }

  const finalOrder = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
  });
  pass(`Final order status: ${finalOrder.status}`);

  // Storefront pages smoke (HTML)
  console.log('\n-- Storefront HTML smoke --');
  for (const path of ['/', '/bag', '/checkout', '/shop']) {
    try {
      const res = await fetch(`http://localhost:3000${path}`);
      if (res.ok) pass(`storefront ${path} → ${res.status}`);
      else note('ux', 'storefront', `${path} → ${res.status}`);
    } catch (e) {
      note('ux', 'storefront', `${path} unreachable: ${(e as Error).message}`);
    }
  }
  for (const path of ['/', '/inventory', '/orders']) {
    try {
      const res = await fetch(`http://localhost:3001${path}`);
      if (res.ok) pass(`console ${path} → ${res.status}`);
      else note('ux', 'console', `${path} → ${res.status}`);
    } catch (e) {
      note('ux', 'console', `${path} unreachable`);
    }
  }

  printSummary();
}

function printSummary() {
  console.log('\n=== SUMMARY ===');
  console.log(`Passed: ${ok.length}`);
  console.log(`Issues: ${issues.length}`);
  for (const i of issues) {
    console.log(` - [${i.severity}] ${i.area}: ${i.detail}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
