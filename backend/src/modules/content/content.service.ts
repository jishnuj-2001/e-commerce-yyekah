import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  CatalogProductDto,
  CatalogService,
} from '../catalog/catalog.service';

const DEFAULT_CONTENT: Record<string, string> = {
  home_hero_title: 'Clothing that feels like home',
  home_hero_body: 'Hand printing, natural dyeing, and embroidery.',
  about_body: 'YYEKAH is a slow fashion atelier rooted in Indian craft.',
  merch_home_featured: '[]',
  merch_handpicked: '[]',
  originals_intro: '',
  handpicked_intro:
    'Selects - pieces we pick for lasting value. Timeless clothing, not trend-driven fashion.',
  collections_intro:
    'Handloom, dye & embroidery — every season stays open. Shop in stock or show interest on sold-through pieces.',
  about_sections: JSON.stringify([
    {
      title: 'Soil & seed',
      body: 'We start with fibre that can return to the earth. Regenerative choices over endless restock — cotton, linen, and plant dyes chosen for breath and longevity.',
      image: '/editorial/values-cotton.png',
    },
    {
      title: 'Dyeing',
      body: 'Indigo and mineral baths set by hand. Colour that ages with you, not plastics that wash out in a season.',
      image: '/editorial/craft-dyeing.png',
    },
    {
      title: 'Handloom',
      body: 'Cloth woven once per edition with weaving communities. No mill overruns. Each yard is counted into a limited cut.',
      image: '/editorial/hero-lookbook.png',
    },
    {
      title: 'Community',
      body: 'Fair-paced work, living wages where we can influence them, and pieces made with people who know the loom — not anonymous factory lines.',
      image: '/editorial/values-cotton.png',
    },
    {
      title: 'Wear longer',
      body: 'When a size sells through, it stays gone. We would rather you repair and restyle than chase the next drop of the same SKU.',
      image: '/editorial/craft-dyeing.png',
    },
  ]),
  home_featured_title: '',
  home_handpicked_title: '',
  policy_returns:
    `Returns

Raise a return from Account → Orders within the live window shown above.

Eligible
• Unused items with original tags attached — not washed, worn, or altered
• Defective, damaged, or wrong items (always eligible — add photos on the request)
• Size / fit (return for a refund, then buy a different size as a new order)

Not eligible
• Items washed, worn, altered, or missing tags
• Final-sale / marked non-returnable pieces
• Exchanges — we do not swap sizes or styles

How to send it back
• Pack the piece as it was delivered
• Keep it ready at the delivery address — reverse pickup uses the order address
• After we approve, we book reverse pickup. Have it ready by the ship-by date. The courier may check unused and tagged
• Self-ship markets: ship to the warehouse we email you, then submit tracking (at least 5 characters) from your account
• We inspect on receipt. If the piece fails QA we close the return with no refund

Editions are not remade — return this piece and buy a different one if you want another size.`,
  policy_refunds:
    `Refunds

Approved refunds are credited to the original payment method within 5–7 banking days after we receive and inspect the return.

• Pre-ship cancels: refund starts as soon as the order is cancelled
• Partial returns: refund covers returned lines only
• Failed automatic refunds: write to support with your order id

Gift cards / store credit are only used when you chose that method at checkout.`,
  policy_shipping:
    `Shipping

Orders usually leave our atelier within 2–4 working days after confirmation. Editions ship in measured batches — not overnight restocks.

• Check delivery on the product page or at checkout with your 6-digit PIN for serviceability and ETA
• Free shipping applies when your bag meets the threshold shown in the store announcement
• Remote or non-serviceable PINs may be declined at checkout
• Tracking appears on your order once the carrier accepts the parcel

Delays around festivals or extreme weather can extend ETA; we update your order status when that happens.`,
  policy_privacy:
    `Privacy

We collect account, order, and delivery details to fulfil purchases, prevent fraud, and support you.

• We do not sell personal data
• Payment is processed by our payment partners; we do not store full card numbers
• Cookies / local storage keep your bag and session working
• Under the DPDP Act, you may request access or deletion via hello@yyekah.com

We keep order records as required for tax and consumer law.`,
  policy_terms:
    `Terms of use

By shopping at YYEKAH you agree to these terms and the policies published on this site.

• Prices are in INR and include applicable taxes unless stated otherwise
• Product photos and descriptions are careful but colour can vary by screen and natural dye
• Limited editions: when a size sells through it is not remade that season
• Title to goods passes on delivery to the address you provide
• Unlawful use of the site, scraping, or abuse of promotions may lead to account suspension

Governing law: India. Consumer disputes follow the Consumer Protection (E-Commerce) Rules, 2020.`,
  policy_grievance:
    `Grievance redressal

For complaints about an order, delivery, return, or refund:

1. Contact support from your order page or hello@yyekah.com
2. We acknowledge within 48 hours
3. We aim to resolve within one month

Grievance Officer details are listed in Settings / footer. You may also approach the consumer forum under applicable Indian law.`,
  policy_pdp_summary:
    'Secure checkout · Taxes included where shown',
};

/** Repair common UTF-8 mojibake (e.g. em dash shown as â€”). */
function repairMojibake(value: string): string {
  return value
    .replace(/â€”/g, '-')
    .replace(/â€“/g, '-')
    .replace(/\u2014/g, '-')
    .replace(/\u2013/g, '-')
    .replace(/â€˜/g, "'")
    .replace(/â€™/g, "'")
    .replace(/â€œ/g, '"')
    .replace(/â€/g, '"')
    .replace(/Â /g, ' ');
}

function parseIdArray(raw?: string): string[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string' && !!x);
  } catch {
    return [];
  }
}

@Injectable()
export class ContentService {
  private defaultsEnsured = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
  ) {}

  async list() {
    const rows = await this.prisma.siteContent.findMany({
      orderBy: { key: 'asc' },
    });
    return rows.map((r) => ({ ...r, value: repairMojibake(r.value) }));
  }

  async upsert(key: string, value: string) {
    const cleaned = repairMojibake(value);
    return this.prisma.siteContent.upsert({
      where: { key },
      create: { key, value: cleaned },
      update: { value: cleaned },
    });
  }

  async getMap(keys?: string[]) {
    const rows = await this.prisma.siteContent.findMany({
      where: keys?.length ? { key: { in: keys } } : undefined,
    });
    const map: Record<string, string> = {};
    for (const r of rows) map[r.key] = repairMojibake(r.value);
    return map;
  }

  async ensureDefaults() {
    if (this.defaultsEnsured) return;
    const keys = Object.keys(DEFAULT_CONTENT);
    const existing = await this.prisma.siteContent.findMany({
      where: { key: { in: keys } },
      select: { key: true },
    });
    const have = new Set(existing.map((r) => r.key));
    const toCreate = Object.entries(DEFAULT_CONTENT)
      .filter(([key]) => !have.has(key))
      .map(([key, value]) => ({ key, value }));
    if (toCreate.length) {
      await this.prisma.siteContent.createMany({
        data: toCreate,
        skipDuplicates: true,
      });
    }
    this.defaultsEnsured = true;
  }

  async getMerch(): Promise<{
    homeFeatured: CatalogProductDto[];
    handpicked: CatalogProductDto[];
    originalsHighlight: CatalogProductDto[];
  }> {
    const map = await this.getMap([
      'merch_home_featured',
      'merch_handpicked',
    ]);

    const homeIds = parseIdArray(map.merch_home_featured);
    const handpickedIds = parseIdArray(map.merch_handpicked);

    const [homeByIds, handpickedByIds, originalsHighlight] = await Promise.all([
      homeIds.length
        ? this.catalog.findPublishedByIds(homeIds)
        : Promise.resolve([]),
      handpickedIds.length
        ? this.catalog.findPublishedByIds(handpickedIds)
        : Promise.resolve([]),
      this.catalog.listPublishedItems({
        isOriginal: true,
        sort: 'featured',
        page: 1,
        pageSize: 6,
      }),
    ]);

    let homeFeatured = homeByIds;
    if (!homeFeatured.length) {
      homeFeatured = await this.catalog.listPublishedItems({
        sort: 'featured',
        page: 1,
        pageSize: 8,
      });
    }

    let handpicked = handpickedByIds;
    if (!handpicked.length) {
      handpicked = await this.catalog.listPublishedItems({
        badge: 'HANDPICKED',
        page: 1,
        pageSize: 24,
      });
    }

    return {
      homeFeatured,
      handpicked,
      originalsHighlight,
    };
  }
}
