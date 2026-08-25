const { PrismaClient } = require("@prisma/client");
const p = new PrismaClient();

(async () => {
  const value =
    "Selects - pieces we pick for lasting value. Timeless clothing, not trend-driven fashion.";
  await p.siteContent.upsert({
    where: { key: "handpicked_intro" },
    create: { key: "handpicked_intro", value },
    update: { value },
  });
  const row = await p.siteContent.findUnique({
    where: { key: "handpicked_intro" },
  });
  console.log(JSON.stringify(row?.value));
  await p.$disconnect();
})().catch(async (e) => {
  console.error(e);
  await p.$disconnect();
  process.exit(1);
});
