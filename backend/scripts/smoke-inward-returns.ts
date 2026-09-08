/**
 * Smoke: purchase inward + return QA pass/fail gates.
 *
 *   npx tsx -r dotenv/config scripts/smoke-inward-returns.ts
 */
import { ConfigService } from '@nestjs/config';
import {
  InwardSource,
  InwardStatus,
  SupportTicketStatus,
  SupportTicketType,
} from '@prisma/client';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { InventoryService } from '../src/modules/inventory/inventory.service';
import { InwardService } from '../src/modules/inventory/inward.service';
import { AlertsService, AuditService } from '../src/modules/alerts/alerts.service';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  const config = new ConfigService();
  const prisma = new PrismaService(config);
  await prisma.$connect();
  const alerts = new AlertsService(prisma);
  const audit = new AuditService(prisma);
  const inventory = new InventoryService(prisma, alerts, audit);
  const inward = new InwardService(prisma, inventory);

  const wh = await prisma.warehouse.findFirst({
    where: { isActive: true },
    orderBy: [{ isPrimary: 'desc' }, { code: 'asc' }],
  });
  assert(wh, 'need an active warehouse');

  const variant = await prisma.productVariant.findFirst({
    where: { product: { status: 'PUBLISHED' } },
  });
  assert(variant, 'need a product variant');

  console.log('— Purchase inward');
  const before =
    (
      await prisma.stockLevel.findUnique({
        where: {
          warehouseId_variantId: {
            warehouseId: wh.id,
            variantId: variant.id,
          },
        },
      })
    )?.onHand ?? 0;

  const draft = await inward.createPurchase({
    warehouseId: wh.id,
    note: 'smoke purchase',
    lines: [{ variantId: variant.id, quantity: 2 }],
  });
  assert(draft.status === InwardStatus.DRAFT, 'draft status');
  await inward.confirmReceive(draft.id, 'smoke');
  const posted = await inward.qa({
    id: draft.id,
    result: 'PASS',
    note: 'smoke QA',
    staffLabel: 'smoke',
  });
  assert(posted.status === InwardStatus.POSTED, 'should post after QA pass');
  const after =
    (
      await prisma.stockLevel.findUnique({
        where: {
          warehouseId_variantId: {
            warehouseId: wh.id,
            variantId: variant.id,
          },
        },
      })
    )?.onHand ?? 0;
  assert(after === before + 2, `stock ${before} → ${after}`);
  const adj = await prisma.inventoryAdjustment.findFirst({
    where: { reason: `inward:${draft.number}` },
  });
  assert(adj?.delta === 2, 'adjustment row');
  console.log('  ok', draft.number, `stock ${before}→${after}`);

  console.log('— Return inward QA fail → no refund');
  const returnTicket = await prisma.supportTicket.findFirst({
    where: {
      type: SupportTicketType.RETURN,
      status: {
        in: [
          SupportTicketStatus.RECEIVED,
          SupportTicketStatus.AWAITING_SHIPMENT,
          SupportTicketStatus.OPEN,
          SupportTicketStatus.IN_PROGRESS,
        ],
      },
    },
    include: { order: { include: { items: true } } },
    orderBy: { createdAt: 'desc' },
  });
  if (!returnTicket) {
    console.log('  skip (no open return ticket)');
  } else {
    // Ensure RECEIVED so ensureReturnInward works from our helper directly
    if (returnTicket.status !== SupportTicketStatus.RECEIVED) {
      await prisma.supportTicket.update({
        where: { id: returnTicket.id },
        data: {
          status: SupportTicketStatus.RECEIVED,
          receivedAt: new Date(),
        },
      });
    }
    const retInward = await inward.ensureReturnInward(returnTicket.id);
    assert(retInward.source === InwardSource.RETURN, 'return source');
    const failed = await inward.qa({
      id: retInward.id,
      result: 'FAIL',
      note: 'smoke reject',
      staffLabel: 'smoke',
    });
    assert(failed.status === InwardStatus.QA_FAILED, 'qa failed');
    const refund = await prisma.supportTicket.findFirst({
      where: {
        relatedReturnId: returnTicket.id,
        type: SupportTicketType.REFUND_REQUEST,
        createdAt: { gte: failed.updatedAt },
      },
    });
    assert(!refund, 'QA fail must not open refund');
    const closed = await prisma.supportTicket.findUnique({
      where: { id: returnTicket.id },
    });
    assert(
      closed?.status === SupportTicketStatus.CLOSED,
      'return closed on QA fail',
    );
    console.log('  ok fail path', retInward.number);
  }

  console.log('smoke-inward-returns: PASS');
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
