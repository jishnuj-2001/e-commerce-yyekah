import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const markets = await prisma.market.findMany({
    select: { id: true, handle: true, name: true, status: true },
    orderBy: { name: 'asc' },
  });
  console.log(`Markets in DB (${markets.length}):`);
  for (const m of markets) {
    console.log(`  - ${m.handle} (${m.name}) [${m.status}]`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
