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
  collections_intro: '',
  home_featured_title: '',
  home_handpicked_title: '',
  policy_returns:
    'Return window: raise a return request within 7 days of delivery for unused items with tags attached. After approval, ship the parcel back within 7 days. Customer arranges return shipping. Defective or wrong items are always eligible.',
  policy_refunds:
    'Approved refunds are processed to the original payment method within 5–7 banking days after we receive and inspect the return (or immediately on pre-ship cancel). Failed automatic refunds are handled by support.',
  policy_shipping:
    'Orders usually leave our atelier within 2–4 working days after confirmation. Delivery ETA is shown when you check your PIN on the product page or at checkout. Free shipping applies above the threshold shown in the store announcement.',
  policy_privacy:
    'We collect account, order, and delivery details to fulfil purchases and support. We do not sell personal data. Contact hello@yyekah.com for access or deletion requests under applicable Indian law including the DPDP Act.',
  policy_terms:
    'By shopping at YYEKAH you agree to our product descriptions, pricing in INR (inclusive of applicable taxes unless stated), and the return/refund policies published on this site. Title to goods passes on delivery.',
  policy_grievance:
    'For complaints, contact our Grievance Officer (details in footer / Settings). We acknowledge within 48 hours and aim to resolve within one month, as required under the Consumer Protection (E-Commerce) Rules, 2020.',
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
