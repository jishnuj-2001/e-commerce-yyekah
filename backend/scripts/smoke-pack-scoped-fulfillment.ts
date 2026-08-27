/**
 * Smoke: multi-WH packs progress independently on the same order.
 *
 *   npx tsx -r dotenv/config scripts/smoke-pack-scoped-fulfillment.ts
 */
import {
  FulfillmentPackStatus,
  OrderStatus,
} from '@prisma/client';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { FulfillmentService } from '../src/modules/orders/fulfillment.service';

async function main() {
  const prisma = new PrismaService();
  await prisma.$connect();

  const fulfillment = new FulfillmentService(
    prisma,
    {
      restock: async () => {
        /* unused in happy-path smoke */
      },
    } as never,
    {
      sendPackFailed: async () => undefined,
    } as never,
  );

  // Prefer orders with ≥2 packs that we can reset to PLANNED (not shipped/delivered)
  const candidates = await prisma.order.findMany({
    where: {
      fulfillmentPacks: { some: {} },
    },
    include: {
      fulfillmentPacks: {
        include: { lines: true, warehouse: true, shipment: true },
        orderBy: { sequence: 'asc' },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 40,
  });

  const order = candidates.find((o) => {
    const resettable = o.fulfillmentPacks.filter(
      (p) =>
        p.status !== FulfillmentPackStatus.SHIPPED &&
        p.status !== FulfillmentPackStatus.DELIVERED &&
        p.status !== FulfillmentPackStatus.EXCEPTION &&
        p.status !== FulfillmentPackStatus.CANCELLED,
    );
    return resettable.length >= 2;
  });

  if (!order) {
    throw new Error(
      'Need an order with ≥2 resettable packs. Create a multi-WH order first.',
    );
  }

  const openPacks = order.fulfillmentPacks.filter(
    (p) =>
      p.status !== FulfillmentPackStatus.SHIPPED &&
      p.status !== FulfillmentPackStatus.DELIVERED &&
      p.status !== FulfillmentPackStatus.EXCEPTION &&
      p.status !== FulfillmentPackStatus.CANCELLED,
  );

  // Reset to PLANNED for a clean run (also clears labels / shipments on these packs)
  await prisma.$transaction(async (tx) => {
    for (const pack of openPacks) {
      if (pack.shipment) {
        await tx.shipmentScan.deleteMany({
          where: { shipmentId: pack.shipment.id },
        });
        await tx.shipment.delete({ where: { id: pack.shipment.id } });
      }
      await tx.fulfillmentPack.update({
        where: { id: pack.id },
        data: {
          status: FulfillmentPackStatus.PLANNED,
          failIntentAt: null,
          failIntentReason: null,
          failIntentRestock: null,
          awbCode: null,
        },
      });
      const sess = await tx.fulfillmentSession.findUnique({
        where: { packId: pack.id },
      });
      if (sess) {
        await tx.fulfillmentLineProgress.deleteMany({
          where: { sessionId: sess.id },
        });
        await tx.fulfillmentSession.delete({ where: { id: sess.id } });
      }
    }
    await tx.order.update({
      where: { id: order.id },
      data: {
        status: OrderStatus.PAID,
        trackingNumber: null,
        courier: null,
      },
    });
  });

  const [packA, packB] = openPacks;
  console.log(
    `Order ${order.orderNumber}: A=${packA.warehouse.code} B=${packB.warehouse.code}`,
  );

  await fulfillment.startPick(order.id, packA.id);
  for (const pl of packA.lines) {
    await fulfillment.pickLine(order.id, packA.id, pl.orderItemId);
  }
  await fulfillment.completePick(order.id, packA.id);
  await fulfillment.startPack(order.id, packA.id);
  for (const pl of packA.lines) {
    await fulfillment.packLine(order.id, packA.id, pl.orderItemId);
  }
  await fulfillment.completePack(order.id, packA.id);

  const midA = await prisma.fulfillmentPack.findUniqueOrThrow({
    where: { id: packA.id },
  });
  const midB = await prisma.fulfillmentPack.findUniqueOrThrow({
    where: { id: packB.id },
  });
  const orderMid = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
  });

  console.log(
    `After Pack A: A=${midA.status} B=${midB.status} order=${orderMid.status}`,
  );

  if (midA.status !== FulfillmentPackStatus.PACKED) {
    throw new Error(`Expected Pack A PACKED, got ${midA.status}`);
  }
  if (midB.status !== FulfillmentPackStatus.PLANNED) {
    throw new Error(
      `Expected Pack B still PLANNED (independent), got ${midB.status}`,
    );
  }
  if (orderMid.status !== OrderStatus.CONFIRMED) {
    throw new Error(
      `Expected order CONFIRMED after first pack packed (sibling still open), got ${orderMid.status}`,
    );
  }

  // Pack B while A is already PACKED
  await fulfillment.startPick(order.id, packB.id);
  for (const pl of packB.lines) {
    await fulfillment.pickLine(order.id, packB.id, pl.orderItemId);
  }
  await fulfillment.completePick(order.id, packB.id);
  await fulfillment.startPack(order.id, packB.id);
  for (const pl of packB.lines) {
    await fulfillment.packLine(order.id, packB.id, pl.orderItemId);
  }
  await fulfillment.completePack(order.id, packB.id);

  const endA = await prisma.fulfillmentPack.findUniqueOrThrow({
    where: { id: packA.id },
  });
  const endB = await prisma.fulfillmentPack.findUniqueOrThrow({
    where: { id: packB.id },
  });
  const endOrder = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
  });

  console.log(
    `After Pack B: A=${endA.status} B=${endB.status} order=${endOrder.status}`,
  );

  if (endB.status !== FulfillmentPackStatus.PACKED) {
    throw new Error(`Expected Pack B PACKED, got ${endB.status}`);
  }
  if (endOrder.status !== OrderStatus.PACKED) {
    throw new Error(
      `Expected order PACKED when all active packs packed, got ${endOrder.status}`,
    );
  }

  const desk = await fulfillment.listDesk({
    stage: 'waybill',
    pageSize: 100,
  });
  const bothOnWaybill =
    desk.items.some((i) => i.packId === packA.id) &&
    desk.items.some((i) => i.packId === packB.id);
  console.log(`Both packs on waybill desk: ${bothOnWaybill}`);
  if (!bothOnWaybill) {
    throw new Error('Expected both PACKED packs on waybill desk');
  }

  console.log('\nPASS: packs progressed independently');
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('\nFAIL:', e);
  process.exit(1);
});
