/**
 * Production bootstrap — markets, warehouses, optional OWNER row.
 *
 * Does NOT seed catalog, demo media, coupons, reviews, mock staff, or test GSTIN.
 * Do not run seed:fresh / seed:fresh:legacy against prod.
 *
 * After migrate deploy + API boot (system roles + empty StoreSettings):
 *   OWNER_EMAIL=you@yyekah.com npm run seed:prod-bootstrap
 *
 * Still create the matching Cognito user in the new staff pool (admin-create-user
 * + OWNER group). This script only writes Postgres.
 *
 * Warehouse code BLR-01 is the single ship origin — replace the address with
 * the real GST origin location before go-live.
 */
import {
  MarketPricingStrategy,
  MarketStatus,
  PriceRoundingRule,
  PrismaClient,
  StaffRole,
  StaffStatus,
} from '@prisma/client';

const prisma = new PrismaClient();

const TEST_GSTIN = '29AAAAA0000A1Z5';

async function ensureIndiaMarket() {
  const market = await prisma.market.upsert({
    where: { handle: 'india' },
    update: {
      name: 'India',
      status: MarketStatus.ACTIVE,
      isPrimary: true,
      countryCodes: ['IN'],
      currencyCode: 'INR',
    },
    create: {
      name: 'India',
      handle: 'india',
      status: MarketStatus.ACTIVE,
      isPrimary: true,
      countryCodes: ['IN'],
      currencyCode: 'INR',
    },
  });

  await prisma.marketPricingSettings.upsert({
    where: { marketId: market.id },
    update: {
      strategy: MarketPricingStrategy.AUTOMATIC,
      priceAdjustmentPercent: 0,
      roundingRule: PriceRoundingRule.NEAREST,
    },
    create: {
      marketId: market.id,
      strategy: MarketPricingStrategy.AUTOMATIC,
      priceAdjustmentPercent: 0,
      roundingRule: PriceRoundingRule.NEAREST,
    },
  });

  await prisma.marketTaxSettings.upsert({
    where: { marketId: market.id },
    update: {
      taxInclusive: true,
      ratePercent: 5,
      dutiesAtDelivery: false,
    },
    create: {
      marketId: market.id,
      taxInclusive: true,
      ratePercent: 5,
      dutiesAtDelivery: false,
    },
  });

  await prisma.market.updateMany({
    where: { NOT: { id: market.id } },
    data: { isPrimary: false },
  });

  await prisma.storeSettings.upsert({
    where: { id: 'default' },
    update: { backupMarketId: market.id },
    create: {
      id: 'default',
      storeName: 'YYEKAH',
      supportEmail: 'hello@yyekah.com',
      backupMarketId: market.id,
    },
  });

  return market;
}

async function ensureWarehouses() {
  let primary = await prisma.warehouse.findFirst({
    where: { isPrimary: true },
  });
  if (!primary) {
    primary = await prisma.warehouse.create({
      data: {
        code: 'BLR-01',
        name: 'Bengaluru Atelier',
        isPrimary: true,
        isActive: true,
        line1: 'Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560038',
      },
    });
  }

  return { primary };
}

async function ensureOwnerPlaceholder() {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!email) {
    console.log(
      'OWNER_EMAIL not set — skipped Postgres OWNER row. Create the Cognito user and matching User (role OWNER) separately.',
    );
    return null;
  }

  const name = email.split('@')[0] || 'Owner';
  const user = await prisma.user.upsert({
    where: { email },
    update: {
      role: StaffRole.OWNER,
      staffStatus: StaffStatus.ACTIVE,
    },
    create: {
      email,
      name,
      role: StaffRole.OWNER,
      staffStatus: StaffStatus.ACTIVE,
    },
  });
  console.log(`OWNER row: ${user.email} (${user.id})`);
  return user;
}

async function warnTestLegalIdentity() {
  const settings = await prisma.storeSettings.findUnique({
    where: { id: 'default' },
  });
  if (settings?.gstin === TEST_GSTIN) {
    console.warn(
      'StoreSettings still has test GSTIN 29AAAAA0000A1Z5 — overwrite legal identity in Console → Settings before go-live.',
    );
  }
}

async function main() {
  const india = await ensureIndiaMarket();
  const warehouses = await ensureWarehouses();
  await ensureOwnerPlaceholder();
  await warnTestLegalIdentity();

  console.log(
    `India market ACTIVE primary (${india.id}). Warehouse: ${warehouses.primary.code} (primary) — pattern address, replace before go-live.`,
  );
  console.log(
    'No catalog, coupons, reviews, or mock staff were seeded. Fill Settings legal fields in console.',
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
