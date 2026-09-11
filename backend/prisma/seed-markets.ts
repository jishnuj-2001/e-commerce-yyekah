/**
 * Seed Markets + reference international shipping rates.
 *
 * Origin: Kerala (Delhivery One rate calculator quotes provided by ops).
 * Modes: DLV Saver (economy) + DLV Premium (faster air).
 *
 * Carrier quotes (INR, approx 0.5–1 kg apparel):
 *   NY / London / Paris: Saver ₹121 (10–12d) · Premium ₹2,300 (3–5d)
 *   Toronto:              Saver ₹121 · Premium ₹2,373
 *   Australia:            Saver ₹3   · Premium ₹2,737
 *   Dubai:                Saver ₹91  · Premium ₹1,306
 *   Singapore (CBD):      Saver ₹3   · Premium ₹1,655
 *
 * Customer rates = presentment currency, with:
 *   - Express ≈ Premium × ~1.20–1.25 (margin for packaging, docs, low volume)
 *   - Standard ≈ Saver with a floor (₹121 / ₹3 savers are not viable as-is for D2C)
 *
 * India stays live Delhivery quotes. Intl markets stay INACTIVE until activated.
 *
 * Create-missing-only: existing markets keep console status, pricing, tax, and
 * shipping. India is always forced ACTIVE + primary.
 *
 * Run: npm run seed:markets
 */
import {
  MarketPricingStrategy,
  MarketStatus,
  PriceRoundingRule,
  PrismaClient,
  ShippingRateType,
} from '@prisma/client';

const prisma = new PrismaClient();

type MarketSeed = {
  handle: string;
  name: string;
  status: MarketStatus;
  isPrimary: boolean;
  countryCodes: string[];
  currencyCode: string;
  pricing: {
    strategy: MarketPricingStrategy;
    fixedRate?: number;
    priceAdjustmentPercent?: number;
    roundingRule: PriceRoundingRule;
  };
  tax: {
    taxInclusive: boolean;
    ratePercent: number;
    dutiesAtDelivery: boolean;
  };
  shipping?: {
    profileName: string;
    zoneName: string;
    countryCodes: string[];
    rates: { name: string; priceMinor: number; type?: ShippingRateType }[];
    /** Documented carrier INR from Delhivery calculator */
    carrierNote: string;
  };
};

const MARKETS: MarketSeed[] = [
  {
    handle: 'india',
    name: 'India',
    status: MarketStatus.ACTIVE,
    isPrimary: true,
    countryCodes: ['IN'],
    currencyCode: 'INR',
    pricing: {
      strategy: MarketPricingStrategy.AUTOMATIC,
      priceAdjustmentPercent: 0,
      roundingRule: PriceRoundingRule.NEAREST,
    },
    tax: {
      taxInclusive: true,
      ratePercent: 5,
      dutiesAtDelivery: false,
    },
  },
  {
    handle: 'us',
    name: 'United States',
    status: MarketStatus.INACTIVE,
    isPrimary: false,
    countryCodes: ['US'],
    currencyCode: 'USD',
    pricing: {
      strategy: MarketPricingStrategy.FIXED_RATE,
      fixedRate: 0.012,
      priceAdjustmentPercent: 8,
      roundingRule: PriceRoundingRule.NEAREST,
    },
    tax: {
      taxInclusive: false,
      ratePercent: 0,
      dutiesAtDelivery: true,
    },
    shipping: {
      profileName: 'General',
      zoneName: 'United States',
      countryCodes: ['US'],
      carrierNote: 'Kerala→NY: Saver ₹121 · Premium ₹2300',
      rates: [
        // Floor above ₹121 saver; ~₹1,850 → $22
        { name: 'Standard · DLV Saver (10–12 days)', priceMinor: 2200 },
        // ₹2300 × 1.2 ≈ ₹2760 → $33
        { name: 'Express · DLV Premium (3–5 days)', priceMinor: 3300 },
      ],
    },
  },
  {
    handle: 'uk',
    name: 'United Kingdom',
    status: MarketStatus.INACTIVE,
    isPrimary: false,
    countryCodes: ['GB'],
    currencyCode: 'GBP',
    pricing: {
      strategy: MarketPricingStrategy.FIXED_RATE,
      fixedRate: 0.0095,
      priceAdjustmentPercent: 8,
      roundingRule: PriceRoundingRule.NEAREST,
    },
    tax: {
      taxInclusive: true,
      ratePercent: 20,
      dutiesAtDelivery: false,
    },
    shipping: {
      profileName: 'General',
      zoneName: 'United Kingdom',
      countryCodes: ['GB'],
      carrierNote: 'Kerala→London: Saver ₹121 · Premium ₹2300',
      rates: [
        // ~₹1,900 → £18
        { name: 'Standard · DLV Saver (10–12 days)', priceMinor: 1800 },
        // ₹2760 → £26–27
        { name: 'Express · DLV Premium (3–5 days)', priceMinor: 2700 },
      ],
    },
  },
  {
    handle: 'europe',
    name: 'Europe',
    status: MarketStatus.INACTIVE,
    isPrimary: false,
    countryCodes: ['DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'AT', 'PT', 'IE'],
    currencyCode: 'EUR',
    pricing: {
      strategy: MarketPricingStrategy.FIXED_RATE,
      fixedRate: 0.011,
      priceAdjustmentPercent: 10,
      roundingRule: PriceRoundingRule.NEAREST,
    },
    tax: {
      taxInclusive: true,
      ratePercent: 19,
      dutiesAtDelivery: false,
    },
    shipping: {
      profileName: 'General',
      zoneName: 'EU major (Paris ref)',
      countryCodes: ['DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'AT', 'PT', 'IE'],
      carrierNote: 'Kerala→Paris: Saver ₹121 · Premium ₹2300',
      rates: [
        // ~₹2,000 → €22
        { name: 'Standard · DLV Saver (10–12 days)', priceMinor: 2200 },
        // ₹2760 → €31
        { name: 'Express · DLV Premium (3–5 days)', priceMinor: 3100 },
      ],
    },
  },
  {
    handle: 'canada',
    name: 'Canada',
    status: MarketStatus.INACTIVE,
    isPrimary: false,
    countryCodes: ['CA'],
    currencyCode: 'CAD',
    pricing: {
      strategy: MarketPricingStrategy.FIXED_RATE,
      fixedRate: 0.016,
      priceAdjustmentPercent: 8,
      roundingRule: PriceRoundingRule.NEAREST,
    },
    tax: {
      taxInclusive: false,
      ratePercent: 0,
      dutiesAtDelivery: true,
    },
    shipping: {
      profileName: 'General',
      zoneName: 'Canada',
      countryCodes: ['CA'],
      carrierNote: 'Kerala→Toronto: Saver ₹121 · Premium ₹2373',
      rates: [
        // Floor ~₹1,900 → C$30
        { name: 'Standard · DLV Saver (10–12 days)', priceMinor: 3000 },
        // ₹2373 × 1.2 ≈ ₹2848 → C$46
        { name: 'Express · DLV Premium (3–5 days)', priceMinor: 4600 },
      ],
    },
  },
  {
    handle: 'australia',
    name: 'Australia',
    status: MarketStatus.INACTIVE,
    isPrimary: false,
    countryCodes: ['AU'],
    currencyCode: 'AUD',
    pricing: {
      strategy: MarketPricingStrategy.FIXED_RATE,
      fixedRate: 0.018,
      priceAdjustmentPercent: 8,
      roundingRule: PriceRoundingRule.NEAREST,
    },
    tax: {
      taxInclusive: false,
      ratePercent: 10,
      dutiesAtDelivery: true,
    },
    shipping: {
      profileName: 'General',
      zoneName: 'Australia',
      countryCodes: ['AU'],
      carrierNote: 'Kerala→AU: Saver ₹3 (ignored as floor) · Premium ₹2737',
      rates: [
        // ₹3 saver not usable; floor ~₹2,100 → A$38
        { name: 'Standard · DLV Saver (10–12 days)', priceMinor: 3800 },
        // ₹2737 × 1.2 ≈ ₹3284 → A$60
        { name: 'Express · DLV Premium (3–5 days)', priceMinor: 6000 },
      ],
    },
  },
  {
    handle: 'uae',
    name: 'United Arab Emirates',
    status: MarketStatus.INACTIVE,
    isPrimary: false,
    countryCodes: ['AE'],
    currencyCode: 'AED',
    pricing: {
      strategy: MarketPricingStrategy.FIXED_RATE,
      fixedRate: 0.044,
      priceAdjustmentPercent: 5,
      roundingRule: PriceRoundingRule.NEAREST,
    },
    tax: {
      taxInclusive: true,
      ratePercent: 5,
      dutiesAtDelivery: false,
    },
    shipping: {
      profileName: 'General',
      zoneName: 'UAE',
      countryCodes: ['AE'],
      carrierNote: 'Kerala→Dubai: Saver ₹91 · Premium ₹1306',
      rates: [
        // Floor above ₹91; ~₹1,000 → AED 45
        { name: 'Standard · DLV Saver (10–12 days)', priceMinor: 4500 },
        // ₹1306 × 1.25 ≈ ₹1630 → AED 75
        { name: 'Express · DLV Premium (3–5 days)', priceMinor: 7500 },
      ],
    },
  },
  {
    handle: 'singapore',
    name: 'Singapore',
    status: MarketStatus.INACTIVE,
    isPrimary: false,
    countryCodes: ['SG'],
    currencyCode: 'SGD',
    pricing: {
      strategy: MarketPricingStrategy.FIXED_RATE,
      fixedRate: 0.016,
      priceAdjustmentPercent: 5,
      roundingRule: PriceRoundingRule.NEAREST,
    },
    tax: {
      taxInclusive: true,
      ratePercent: 9,
      dutiesAtDelivery: false,
    },
    shipping: {
      profileName: 'General',
      zoneName: 'Singapore',
      countryCodes: ['SG'],
      carrierNote: 'Kerala→Central Boulevard: Saver ₹3 (floor) · Premium ₹1655',
      rates: [
        // Floor ~₹1,350 → S$22
        { name: 'Standard · DLV Saver (10–12 days)', priceMinor: 2200 },
        // ₹1655 × 1.25 ≈ ₹2070 → S$34
        { name: 'Express · DLV Premium (3–5 days)', priceMinor: 3400 },
      ],
    },
  },
];

async function seedShippingIfMissing(
  marketId: string,
  shipping: NonNullable<MarketSeed['shipping']>,
) {
  const existing = await prisma.shippingProfile.count({ where: { marketId } });
  if (existing > 0) return false;

  const profile = await prisma.shippingProfile.create({
    data: {
      marketId,
      name: shipping.profileName,
    },
  });

  const zone = await prisma.shippingZone.create({
    data: {
      profileId: profile.id,
      name: shipping.zoneName,
      countryCodes: shipping.countryCodes.map((c) => c.toUpperCase()),
    },
  });

  for (const rate of shipping.rates) {
    await prisma.shippingRate.create({
      data: {
        zoneId: zone.id,
        name: rate.name,
        type: rate.type ?? ShippingRateType.FLAT,
        priceMinor: rate.priceMinor,
      },
    });
  }
  return true;
}

async function main() {
  for (const m of MARKETS) {
    const created = await prisma.market.upsert({
      where: { handle: m.handle },
      update: {},
      create: {
        name: m.name,
        handle: m.handle,
        status: m.status,
        isPrimary: m.isPrimary,
        countryCodes: [...m.countryCodes],
        currencyCode: m.currencyCode,
      },
    });

    await prisma.marketPricingSettings.upsert({
      where: { marketId: created.id },
      update: {},
      create: { marketId: created.id, ...m.pricing },
    });

    await prisma.marketTaxSettings.upsert({
      where: { marketId: created.id },
      update: {},
      create: { marketId: created.id, ...m.tax },
    });

    if (m.shipping) {
      const seeded = await seedShippingIfMissing(created.id, m.shipping);
      if (seeded) {
        console.log(`  ${m.name} [${m.shipping.carrierNote}]`);
        console.log(
          `    → ${m.shipping.rates
            .map((r) => `${r.name}=${(r.priceMinor / 100).toFixed(2)} ${m.currencyCode}`)
            .join(' · ')}`,
        );
      } else {
        console.log(`  ${m.name} (kept existing shipping)`);
      }
    } else {
      console.log(`  ${m.name} (no seed shipping)`);
    }
  }

  const india = await prisma.market.findUnique({ where: { handle: 'india' } });
  if (india) {
    await prisma.market.updateMany({
      where: { NOT: { id: india.id } },
      data: { isPrimary: false },
    });
    await prisma.market.update({
      where: { id: india.id },
      data: { isPrimary: true, status: MarketStatus.ACTIVE },
    });
    await prisma.storeSettings.upsert({
      where: { id: 'default' },
      update: { backupMarketId: india.id },
      create: { id: 'default', backupMarketId: india.id },
    });
  }

  console.log(
    `\nEnsured ${MARKETS.length} markets (create-missing-only; India ACTIVE + primary).`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
