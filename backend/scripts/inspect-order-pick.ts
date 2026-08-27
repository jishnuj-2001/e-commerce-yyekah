import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const o = await prisma.order.findFirst({
    where: { orderNumber: 'YYK-20260826-07JE' },
    include: {
      fulfillmentPacks: {
        include: {
          lines: { include: { orderItem: true } },
          session: { include: { lines: true } },
        },
      },
      supportTickets: {
        where: { type: 'REFUND_REQUEST' },
        orderBy: { createdAt: 'desc' },
        take: 8,
      },
    },
  });
  console.log(
    JSON.stringify(
      o
        ? {
            id: o.id,
            status: o.status,
            refundStatus: o.refundStatus,
            refundAmountPaise: o.refundAmountPaise,
            packs: o.fulfillmentPacks.map((x) => ({
              id: x.id,
              seq: x.sequence,
              status: x.status,
              note: x.exceptionNote,
              session: x.session
                ? {
                    id: x.session.id,
                    phase: x.session.phase,
                    lines: x.session.lines,
                  }
                : null,
              lines: x.lines.map((l) => ({
                itemId: l.orderItemId,
                name: l.orderItem.productName,
                qty: l.quantity,
                variantId: l.orderItem.variantId,
              })),
            })),
            tickets: o.supportTickets.map((t) => ({
              id: t.id,
              n: t.ticketNumber,
              status: t.status,
              amt: t.refundAmountPaise,
              msg: t.message.slice(0, 120),
            })),
          }
        : null,
      null,
      2,
    ),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
