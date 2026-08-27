import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const items = await prisma.orderItem.findMany({
    where: { OR: [{ compareAtPaise: null }, { compareAtPaise: 0 }] },
    include: { variant: { include: { product: true } } },
  });
  let n = 0;
  for (const i of items) {
    const cat =
      i.variant?.product?.compareAtPaise ??
      i.variant?.product?.pricePaise ??
      i.unitPaise;
    const cmp = Math.max(cat || i.unitPaise, i.unitPaise);
    await prisma.orderItem.update({
      where: { id: i.id },
      data: { compareAtPaise: cmp },
    });
    n++;
  }
  console.log("backfilled", n);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
