/**
 * Smoke: single-pack pick → pack lands on the waybill desk.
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
    return resettable.length >= 1;
  });

  if (!order) {
    throw new Error(
      'Need an order with ≥1 resettable pack. Place a storefront order first.',
    );
  }

  const openPacks = order.fulfillmentPacks.filter(
    (p) =>
      p.status !== FulfillmentPackStatus.SHIPPED &&
      p.status !== FulfillmentPackStatus.DELIVERED &&
      p.status !== FulfillmentPackStatus.EXCEPTION &&
      p.status !== FulfillmentPackStatus.CANCELLED,
  );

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
        status: OrderStatus.CONFIRMED,
        trackingNumber: null,
        courier: null,
      },
    });
  });

  const pack = openPacks[0];
  console.log(
    `Order ${order.orderNumber}: pack=${pack.id} WH=${pack.warehouse.code} (openPacks=${openPacks.length})`,
  );

  await fulfillment.startPick(order.id, pack.id);
  for (const pl of pack.lines) {
    await fulfillment.pickLine(order.id, pack.id, pl.orderItemId);
  }
  await fulfillment.completePick(order.id, pack.id);
  await fulfillment.startPack(order.id, pack.id);
  for (const pl of pack.lines) {
    await fulfillment.packLine(order.id, pack.id, pl.orderItemId);
  }
  await fulfillment.completePack(order.id, pack.id);

  const packed = await prisma.fulfillmentPack.findUniqueOrThrow({
    where: { id: pack.id },
  });
  const endOrder = await prisma.order.findUniqueOrThrow({
    where: { id: order.id },
  });

  console.log(`After pack: pack=${packed.status} order=${endOrder.status}`);

  if (packed.status !== FulfillmentPackStatus.PACKED) {
    throw new Error(`Expected pack PACKED, got ${packed.status}`);
  }
  if (endOrder.status !== OrderStatus.PACKED) {
    throw new Error(
      `Expected order PACKED when the sole active pack is packed, got ${endOrder.status}`,
    );
  }

  const desk = await fulfillment.listDesk({
    stage: 'waybill',
    pageSize: 100,
  });
  const onWaybill = desk.items.some((i) => i.packId === pack.id);
  console.log(`Pack on waybill desk: ${onWaybill}`);
  if (!onWaybill) {
    throw new Error('Expected PACKED pack on waybill desk');
  }

  console.log('\nPASS: single pack picked, packed, on waybill desk');
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('\nFAIL:', e);
  process.exit(1);
});
