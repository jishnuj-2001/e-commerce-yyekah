const { PrismaClient } = require("@prisma/client");

const p = new PrismaClient();

/** Fix classic UTF-8 mojibake for en/em dashes and curly quotes. */
function repairMojibake(value) {
  return value
    .replace(/â€”/g, "—")
    .replace(/â€“/g, "–")
    .replace(/â€˜/g, "‘")
    .replace(/â€™/g, "’")
    .replace(/â€œ/g, "“")
    .replace(/â€/g, "”")
    .replace(/Ã—/g, "×")
    .replace(/Â /g, " ");
}

(async () => {
  const rows = await p.siteContent.findMany();
  let fixed = 0;
  for (const row of rows) {
    const next = repairMojibake(row.value);
    if (next !== row.value) {
      await p.siteContent.update({
        where: { key: row.key },
        data: { value: next },
      });
      console.log("fixed", row.key);
      console.log("  before:", JSON.stringify(row.value));
      console.log("  after: ", JSON.stringify(next));
      fixed += 1;
    }
  }
  // Also normalize handpicked_intro to a clean ASCII hyphen if still weird
  const hp = await p.siteContent.findUnique({ where: { key: "handpicked_intro" } });
  if (hp) {
    console.log("handpicked_intro now:", JSON.stringify(hp.value));
  }
  console.log(`done — updated ${fixed} row(s)`);
  await p.$disconnect();
})().catch(async (e) => {
  console.error(e);
  await p.$disconnect();
  process.exit(1);
});
