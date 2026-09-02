/**
 * Smoke: Orders console consistency — counts vs list, export filters,
 * payment paid semantics, desk stage mapping.
 *
 * Manual UI checklist (Orders UX polish):
 * - Create order: compact +dial select; Clear customer + Reset form; Ship-to
 *   selector when customer has saved addresses / last order
 * - Orders tabs: no vertical scrollbar on tab row
 * - Pick & pack: Orders-style Tabs; complete pick stays on Pick (Open Pack CTA)
 * - DateField: quick chips; selected day solid accent (no gradient)
 * - Buttons: primary/secondary hairline elevation
 *
 *   npx tsx -r dotenv/config scripts/smoke-orders-console-consistency.ts
 */
import { ConfigService } from '@nestjs/config';
import { OrderStatus, RefundStatus } from '@prisma/client';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { OrdersService } from '../src/modules/orders/orders.service';

/** Mirror of console-ui/src/lib/orders-desk.ts deskStageForPack */
function deskStageForPack(
  status: string,
  awbCode?: string | null,
): string {
  switch (status) {
    case 'PLANNED':
    case 'PICKING':
      return 'to_pick';
    case 'PACKING':
      return 'packing';
    case 'PACKED':
      return awbCode ? 'ready' : 'waybill';
    case 'LABELLED':
      return 'ready';
    case 'SHIPPED':
    case 'DELIVERED':
      return 'out';
    case 'EXCEPTION':
    case 'CANCELLED':
      return 'failed';
    default:
      return 'to_pick';
  }
}

const VIEW_STATUS: { key: string; statuses?: OrderStatus[] }[] = [
  { key: 'all' },
  { key: 'needsConfirmation', statuses: [OrderStatus.PAID] },
  { key: 'needsFulfillment', statuses: [OrderStatus.CONFIRMED] },
  { key: 'readyToShip', statuses: [OrderStatus.PACKED] },
  {
    key: 'paymentAttention',
    statuses: [OrderStatus.PENDING_PAYMENT, OrderStatus.FAILED_PAYMENT],
  },
  {
    key: 'inTransit',
    statuses: [OrderStatus.PARTIALLY_SHIPPED, OrderStatus.SHIPPED],
  },
  {
    key: 'closed',
    statuses: [OrderStatus.DELIVERED, OrderStatus.CANCELLED],
  },
];

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  const config = new ConfigService();
  const prisma = new PrismaService(config);
  await prisma.$connect();

  const stub = {} as never;
  const orders = new OrdersService(
    prisma,
    stub,
    stub,
    stub,
    stub,
    stub,
    stub,
    stub,
    stub,
    stub,
    stub,
    stub,
    stub,
    stub,
    stub,
  );

  console.log('— desk stage mapping');
  assert(deskStageForPack('LABELLED') === 'ready', 'LABELLED → ready');
  assert(deskStageForPack('PACKED', null) === 'waybill', 'PACKED no AWB → waybill');
  assert(deskStageForPack('PACKED', 'AWB1') === 'ready', 'PACKED+AWB → ready');
  assert(deskStageForPack('PACKING') === 'packing', 'PACKING → packing');
  assert(deskStageForPack('EXCEPTION') === 'failed', 'EXCEPTION → failed');
  console.log('  ok');

  console.log('— counts keys');
  const counts = await orders.counts();
  for (const k of [
    'all',
    'needsConfirmation',
    'needsFulfillment',
    'readyToShip',
    'paymentAttention',
    'inTransit',
    'closed',
  ]) {
    assert(typeof counts[k] === 'number', `missing count key ${k}`);
  }
  assert(
    counts.readyToShip === (counts[OrderStatus.PACKED] ?? 0),
    'readyToShip === PACKED group',
  );
  console.log('  ok', {
    all: counts.all,
    readyToShip: counts.readyToShip,
  });

  console.log('— counts vs list totals (no filters)');
  for (const view of VIEW_STATUS) {
    const list = await orders.adminList({
      statuses: view.statuses,
      page: 1,
      pageSize: 1,
    });
    const expected =
      view.key === 'all' ? counts.all : (counts[view.key] ?? 0);
    assert(
      list.total === expected,
      `${view.key}: list.total=${list.total} !== counts=${expected}`,
    );
  }
  console.log('  ok');

  console.log('— paymentStatus=paid excludes FAILED_PAYMENT');
  const paidList = await orders.adminList({
    paymentStatus: 'paid',
    page: 1,
    pageSize: 100,
  });
  assert(
    paidList.items.every((o) => o.status !== OrderStatus.FAILED_PAYMENT),
    'paid list contains FAILED_PAYMENT',
  );
  console.log('  ok');

  const wh = await prisma.warehouse.findFirst({
    where: { isActive: true },
    orderBy: { code: 'asc' },
  });
  if (wh) {
    console.log(`— warehouse filter ${wh.code}`);
    const filteredCounts = await orders.counts({ warehouseId: wh.id });
    const filteredList = await orders.adminList({
      warehouseId: wh.id,
      page: 1,
      pageSize: 1,
    });
    assert(
      filteredList.total === filteredCounts.all,
      `filtered list ${filteredList.total} !== counts.all ${filteredCounts.all}`,
    );

    const csv = await orders.adminExportCsv({ warehouseId: wh.id });
    const listCheck = await orders.adminList({
      warehouseId: wh.id,
      page: 1,
      pageSize: 50,
    });
    for (const o of listCheck.items.slice(0, 10)) {
      assert(
        csv.includes(o.orderNumber),
        `export missing ${o.orderNumber} for WH ${wh.code}`,
      );
    }
    console.log('  ok', {
      filteredAll: filteredCounts.all,
      csvRows: Math.max(0, csv.split('\n').filter(Boolean).length - 1),
    });
  } else {
    console.log('— skip warehouse filter (no active warehouse)');
  }

  console.log('— paymentLinkUrl column');
  await prisma.order.findFirst({
    select: { id: true, paymentLinkUrl: true },
  });
  console.log('  ok');

  const refunded = await prisma.order.count({
    where: { refundStatus: { not: RefundStatus.NONE } },
  });
  const refundedList = await orders.adminList({
    paymentStatus: 'refunded',
    page: 1,
    pageSize: 1,
  });
  assert(
    refundedList.total === refunded,
    `refunded list ${refundedList.total} !== ${refunded}`,
  );

  console.log('\nAll smoke checks passed.');
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('\nSMOKE FAILED:', e);
  process.exit(1);
});
