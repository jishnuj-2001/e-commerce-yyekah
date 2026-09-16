/**
 * One-time cleanup: remove legacy phone-only customer User rows with no orders
 * and no support tickets (email-login-only going forward).
 *
 * Usage: npx ts-node --transpile-only scripts/purge-legacy-phone-customers.ts
 * Dry-run (default): lists candidates. Pass --apply to delete.
 */
import { PrismaClient, StaffRole } from '@prisma/client';

const prisma = new PrismaClient();
const apply = process.argv.includes('--apply');

async function main() {
  const candidates = await prisma.user.findMany({
    where: {
      role: StaffRole.CUSTOMER,
      phone: { not: null },
      OR: [{ email: null }, { email: '' }],
    },
    select: {
      id: true,
      phone: true,
      name: true,
      createdAt: true,
      _count: {
        select: {
          orders: true,
          supportTickets: true,
          addresses: true,
          wishlistItems: true,
          savedCartItems: true,
        },
      },
    },
  });

  const deletable = candidates.filter(
    (u) =>
      u._count.orders === 0 &&
      u._count.supportTickets === 0,
  );
  const skipped = candidates.filter(
    (u) =>
      u._count.orders > 0 || u._count.supportTickets > 0,
  );

  console.log(
    `Phone-only customers: ${candidates.length} · deletable (0 orders/tickets): ${deletable.length} · skipped: ${skipped.length}`,
  );
  for (const u of deletable) {
    console.log(
      `  ${apply ? 'DELETE' : 'would delete'} ${u.id} phone=${u.phone} name=${u.name ?? '-'}`,
    );
  }
  for (const u of skipped) {
    console.log(
      `  skip ${u.id} phone=${u.phone} orders=${u._count.orders} tickets=${u._count.supportTickets}`,
    );
  }

  if (!apply) {
    console.log('\nDry-run only. Re-run with --apply to delete.');
    return;
  }

  let deleted = 0;
  for (const u of deletable) {
    await prisma.$transaction(async (tx) => {
      await tx.address.deleteMany({ where: { userId: u.id } });
      await tx.wishlistItem.deleteMany({ where: { userId: u.id } });
      await tx.savedCartItem.deleteMany({ where: { userId: u.id } });
      await tx.announcementDelivery.deleteMany({ where: { userId: u.id } });
      await tx.user.delete({ where: { id: u.id } });
    });
    deleted += 1;
  }
  console.log(`\nDeleted ${deleted} legacy phone-only customer(s).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
