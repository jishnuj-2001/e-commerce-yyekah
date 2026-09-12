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

Raise a return from Account → Orders within {{return_window}} of delivery.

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
• {{reverse_how}}
• Send the parcel back within {{ship_back}} of approval
• We inspect on receipt. If the piece fails QA we close the return with no refund

Editions are not remade — return this piece and buy a different one if you want another size.`,
  policy_refunds:
    `Refunds

Approved refunds go back to the original payment method within 5–7 banking days after we receive the parcel and it passes QC.

• Unpaid checkouts: released as soon as you cancel
• Paid orders before dispatch: open a cancel request from the order — support confirms, then we refund
• Partial returns: refund covers returned lines only
• Failed automatic refunds: write to {{support_email}} with your order id

Gift cards / store credit are only used when you chose that method at checkout.`,
  policy_shipping:
    `Shipping

Orders usually leave our atelier within 2–4 working days after confirmation. Editions ship in measured batches — not overnight restocks.

• Check delivery on the product page or at checkout with your PIN
• Free shipping applies when your bag reaches {{free_shipping}}
• Remote or non-serviceable PINs may be declined at checkout
• Tracking appears on your order once the carrier accepts the parcel
• Other markets use the rate shown at checkout

Delays around festivals or extreme weather can extend ETA; we update your order status when that happens.`,
  policy_privacy:
    `Privacy

We collect account, order, and delivery details to fulfil purchases, prevent fraud, and support you.

• We do not sell personal data
• Sign-in is an email one-time code — we do not set a shop password
• Payments are processed at checkout; we do not store full card numbers
• Delivery partners receive the address needed to ship
• Essential cookies keep you signed in and remember your bag; we do not run advertising pixels
• You may request access or deletion via {{support_email}}

We keep order records as required for tax and consumer law.`,
  policy_terms:
    `Terms of use

By shopping at YYEKAH you agree to these terms and the policies published on this site.

• Prices include applicable taxes where shown
• Checkout methods: {{payments}}
• Product photos and descriptions are careful but colour can vary by screen and natural dye
• Limited editions: when a size sells through it is not remade that season
• We refund — we do not exchange sizes or styles
• Title to goods passes on delivery to the address you provide
• Unlawful use of the site, scraping, or abuse of promotions may lead to account suspension
• Seller: {{seller}}

Governing law: India. Consumer disputes follow the Consumer Protection (E-Commerce) Rules, 2020.`,
  policy_grievance:
    `Grievance redressal

For complaints about an order, delivery, return, or refund:

1. Open a ticket from Account → Orders or email {{support_email}}
2. We acknowledge within 48 hours
3. We aim to resolve within one month

Officer details for this shop are listed above. You may also approach the consumer forum under applicable Indian law.`,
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
