import { PrismaService } from '../../common/prisma/prisma.service';

const DEFAULT_GST_PERCENT = 5;
export const DEFAULT_FREIGHT_GST_BPS = 1800;

/** India primary market default GST % → basis points for invoice fallback. */
export async function resolveDefaultGstRateBps(
  prisma: PrismaService,
  marketId?: string | null,
): Promise<number> {
  if (marketId) {
    const row = await prisma.marketTaxSettings.findUnique({
      where: { marketId },
    });
    if (row?.ratePercent != null) {
      return Math.round(row.ratePercent * 100);
    }
  }
  const market = await prisma.market.findFirst({
    where: {
      OR: [{ isPrimary: true }, { handle: 'india' }],
    },
    include: { tax: true },
    orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
  });
  const pct = market?.tax?.ratePercent ?? DEFAULT_GST_PERCENT;
  return Math.round(pct * 100);
}

export type GstBreakupOpts = {
  defaultGstRateBps?: number;
  freightGstRateBps?: number;
};

export const DEFAULT_GST_BREAKUP_OPTS: GstBreakupOpts = {
  freightGstRateBps: DEFAULT_FREIGHT_GST_BPS,
};
