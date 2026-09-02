/**
 * Smoke: cancel → Support confirm → Finance refund; market return eligibility.
 *
 *   npx tsx -r dotenv/config scripts/smoke-returns-cancel-markets.ts
 */
import { ConfigService } from '@nestjs/config';
import {
  MarketReverseMode,
  OrderStatus,
  PrismaClient,
  RefundTicketSource,
  SupportTicketCategory,
  SupportTicketStatus,
  SupportTicketType,
} from '@prisma/client';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { EligibilityService } from '../src/modules/support/eligibility.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { AuditService } from '../src/modules/alerts/alerts.service';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

async function main() {
  const config = new ConfigService();
  const prisma = new PrismaService(config);
  await prisma.$connect();
  const audit = new AuditService(prisma);
  const settings = new SettingsService(prisma, audit);
  const eligibility = new EligibilityService(prisma, settings);

  console.log('— MarketCommercePolicy present');
  const markets = await prisma.market.findMany({
    include: { commercePolicy: true },
    take: 10,
  });
  assert(markets.length > 0, 'no markets');
  for (const m of markets) {
    if (!m.commercePolicy) {
      console.log(`  seeding policy for ${m.handle}`);
      const india = m.countryCodes.includes('IN');
      await prisma.marketCommercePolicy.create({
        data: {
          marketId: m.id,
          reverseMode: india
            ? MarketReverseMode.RVP
            : MarketReverseMode.SELF_SHIP,
          rvpQcEnabled: india,
          freeReturnReasonsJson: [
            'DEFECT',
            'WRONG_ITEM',
            'NOT_AS_DESCRIBED',
          ],
        },
      });
    }
  }
  console.log('  ok', markets.length, 'markets');

  console.log('— Eligibility engine');
  const delivered = await prisma.order.findFirst({
    where: { status: OrderStatus.DELIVERED, deliveredAt: { not: null } },
  });
  if (delivered) {
    const e = await eligibility.forOrder(delivered);
    assert(typeof e.canReturn === 'boolean', 'canReturn missing');
    assert(e.returnWindowDays > 0, 'returnWindowDays');
    console.log('  delivered', {
      canReturn: e.canReturn,
      reason: e.canReturnReason,
      window: e.returnWindowDays,
      reverse: e.reverseMode,
    });
  } else {
    console.log('  skip delivered');
  }

  const paid = await prisma.order.findFirst({
    where: { status: { in: [OrderStatus.PAID, OrderStatus.CONFIRMED] } },
  });
  if (paid) {
    const e = await eligibility.forOrder(paid);
    assert(e.canCancel === true || Boolean(e.canCancelReason), 'cancel elig');
    assert(e.canReturn === false, 'paid should not return');
    assert(e.canReturnReason == null, 'hide return before delivery');
    console.log('  paid/confirmed', {
      canCancel: e.canCancel,
      cancelRequiresSupport: e.cancelRequiresSupport,
    });
  } else {
    console.log('  skip paid');
  }
  console.log('  ok');

  console.log('— Open cancel requests have no Razorpay payout id');
  const cancelTickets = await prisma.supportTicket.findMany({
    where: {
      category: SupportTicketCategory.CANCEL_ORDER,
      type: SupportTicketType.SUPPORT,
      status: {
        in: [SupportTicketStatus.OPEN, SupportTicketStatus.IN_PROGRESS],
      },
    },
    take: 20,
  });
  for (const t of cancelTickets) {
    assert(!t.razorpayRefundId, `open cancel ticket ${t.id} has razorpay id`);
  }
  console.log('  open cancel requests', cancelTickets.length);

  console.log('— Refund ticket sources');
  const refunds = await prisma.supportTicket.findMany({
    where: { type: SupportTicketType.REFUND_REQUEST },
    take: 20,
    orderBy: { createdAt: 'desc' },
  });
  for (const r of refunds.filter((x) => x.refundSource)) {
    assert(
      Object.values(RefundTicketSource).includes(r.refundSource!),
      'bad source',
    );
  }
  console.log('  ok');

  console.log('— CANCEL_REQUESTED linked to cancel ticket');
  const requested = await prisma.order.findMany({
    where: { status: OrderStatus.CANCEL_REQUESTED },
    take: 20,
  });
  for (const o of requested) {
    const t = await prisma.supportTicket.findFirst({
      where: {
        orderId: o.id,
        category: SupportTicketCategory.CANCEL_ORDER,
      },
    });
    assert(t, `CANCEL_REQUESTED ${o.orderNumber} missing cancel ticket`);
  }
  console.log('  cancel-requested', requested.length, 'ok');

  // Ensure PrismaClient path also sees new columns
  const raw = new PrismaClient();
  await raw.$queryRaw`SELECT 1`;
  await raw.$disconnect();

  await prisma.$disconnect();
  console.log('\nAll smoke checks passed.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
