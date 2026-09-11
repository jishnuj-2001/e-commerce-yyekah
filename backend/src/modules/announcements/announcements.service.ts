import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AnnouncementCampaignStatus,
  AnnouncementDeliveryStatus,
  AnnouncementType,
  CouponAppliesTo,
  StaffRole,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { safeCampaignHref } from '../../common/http/safe-href';
import { AlertsService } from '../alerts/alerts.service';
import { NotificationsService } from '../notifications/notifications.service';
import { absoluteStorefrontHref } from '../notifications/email-layout';
import { formatCouponOfferCopy } from '../promotions/coupon-copy';

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly alerts: AlertsService,
  ) {}

  /**
   * Shopper audience: CUSTOMER accounts, plus any account that has placed orders
   * (staff who also shop on the same User row — e.g. OWNER with a storefront login).
   */
  private shopperAudienceWhere() {
    return {
      OR: [
        { role: StaffRole.CUSTOMER },
        { orders: { some: {} } },
      ],
    };
  }

  /**
   * Opted-in shoppers with a verified profile email (not checkout email).
   */
  private async listOptedInRecipients(): Promise<
    { userId: string; email: string }[]
  > {
    const shoppers = await this.prisma.user.findMany({
      where: {
        AND: [
          this.shopperAudienceWhere(),
          {
            announceEmailOptIn: true,
            emailVerifiedAt: { not: null },
            email: { not: null },
          },
        ],
      },
      select: { id: true, email: true },
    });

    const byEmail = new Map<string, { userId: string; email: string }>();
    for (const u of shoppers) {
      const email = u.email?.trim().toLowerCase();
      if (!email?.includes('@')) continue;
      if (byEmail.has(email)) continue;
      byEmail.set(email, { userId: u.id, email });
    }
    return [...byEmail.values()];
  }

  async resolveSendAudience(
    requested?: string[],
    opts?: { couponId?: string },
  ): Promise<{
    customers: number;
    optedIn: number;
    optedInWithEmail: number;
    optedInNoEmail: number;
    optedOut: number;
    override: boolean;
    audienceLabel: string;
    eligible: { userId: string; email: string }[];
    skipped: { email: string; reason: string }[];
  }> {
    const stats = await this.audienceStats();
    let pool = await this.listOptedInRecipients();
    let audienceLabel = `${pool.length} opted-in`;

    if (opts?.couponId) {
      const coupon = await this.prisma.coupon.findUnique({
        where: { id: opts.couponId },
        select: { appliesTo: true, targetIds: true },
      });
      if (coupon?.appliesTo === CouponAppliesTo.CUSTOMERS) {
        const targets = new Set(
          coupon.targetIds.map((t) => t.trim().toLowerCase()),
        );
        pool = pool.filter(
          (r) => targets.has(r.email) || targets.has(r.userId.toLowerCase()),
        );
        audienceLabel = `${pool.length} customers on this offer`;
      }
    }

    const wanted = [
      ...new Set(
        (requested ?? [])
          .map((e) => e.trim().toLowerCase())
          .filter((e) => e.includes('@')),
      ),
    ];
    if (!wanted.length) {
      return {
        ...stats,
        override: false,
        optedInWithEmail: pool.length,
        audienceLabel,
        eligible: pool,
        skipped: [],
      };
    }

    const optedByEmail = new Map(pool.map((r) => [r.email, r]));
    const eligible: { userId: string; email: string }[] = [];
    const skipped: { email: string; reason: string }[] = [];

    const shoppers = await this.prisma.user.findMany({
      where: {
        AND: [
          this.shopperAudienceWhere(),
          {
            OR: wanted.map((email) => ({
              email: { equals: email, mode: 'insensitive' as const },
            })),
          },
        ],
      },
      select: {
        email: true,
        emailVerifiedAt: true,
        announceEmailOptIn: true,
      },
    });
    const byEmail = new Map(
      shoppers
        .filter((u) => u.email?.includes('@'))
        .map((u) => [u.email!.trim().toLowerCase(), u]),
    );

    for (const email of wanted) {
      const hit = optedByEmail.get(email);
      if (hit) {
        eligible.push(hit);
        continue;
      }
      const row = byEmail.get(email);
      let reason = 'Not a storefront customer';
      if (row) {
        const verified = Boolean(
          row.emailVerifiedAt && row.email?.includes('@'),
        );
        if (!row.announceEmailOptIn) {
          reason = 'Opted out of offers emails';
        } else if (!verified) reason = 'No verified profile email';
        else if (opts?.couponId && !optedByEmail.has(email)) {
          reason = 'Not on this offer';
        } else reason = 'Not eligible';
      }
      skipped.push({ email, reason });
    }

    return {
      ...stats,
      override: true,
      optedInWithEmail: eligible.length,
      audienceLabel: `${eligible.length} selected`,
      eligible,
      skipped,
    };
  }

  async audienceStats() {
    const shoppers = await this.prisma.user.findMany({
      where: this.shopperAudienceWhere(),
      select: {
        email: true,
        emailVerifiedAt: true,
        announceEmailOptIn: true,
      },
    });

    let optedIn = 0;
    let optedInNoEmail = 0;
    let optedOut = 0;
    const emails = new Set<string>();

    for (const u of shoppers) {
      const email = u.email?.trim().toLowerCase();
      const verified = Boolean(u.emailVerifiedAt && email?.includes('@'));
      // Eligible for announcements only when BOTH opt-in and verified profile email
      if (u.announceEmailOptIn && verified) {
        optedIn += 1;
        emails.add(email!);
        continue;
      }
      if (u.announceEmailOptIn && !verified) {
        optedInNoEmail += 1;
        continue;
      }
      optedOut += 1;
    }

    return {
      customers: shoppers.length,
      /** Opt-in + verified profile email (both required) */
      optedIn,
      /** Distinct emails we will send to (same gate as optedIn) */
      optedInWithEmail: emails.size,
      /** Toggle on but no verified profile email — not counted as “on” */
      optedInNoEmail,
      optedOut,
    };
  }

  listCampaigns() {
    return this.prisma.announcementCampaign.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async getCampaign(id: string) {
    const campaign = await this.prisma.announcementCampaign.findUnique({
      where: { id },
      include: {
        deliveries: {
          where: { status: AnnouncementDeliveryStatus.FAILED },
          orderBy: { createdAt: 'desc' },
          take: 200,
        },
      },
    });
    if (!campaign) throw new NotFoundException('Campaign not found');
    const pending = Math.max(0, campaign.total - campaign.sent);
    return {
      ...campaign,
      pending,
      failures: campaign.deliveries,
      deliveries: undefined,
    };
  }

  async previewDefaults(params: {
    type: AnnouncementType;
    couponId?: string;
    saleWindowId?: string;
    collectionId?: string;
  }) {
    if (params.type === AnnouncementType.COUPON) {
      if (!params.couponId) {
        throw new BadRequestException('couponId required');
      }
      const coupon = await this.prisma.coupon.findUnique({
        where: { id: params.couponId },
        include: { market: { select: { name: true } } },
      });
      if (!coupon) throw new NotFoundException('Coupon not found');
      let collectionTitles: string[] = [];
      let productNames: string[] = [];
      if (
        coupon.appliesTo === CouponAppliesTo.COLLECTION &&
        coupon.targetIds.length
      ) {
        collectionTitles = (
          await this.prisma.collection.findMany({
            where: { id: { in: coupon.targetIds } },
            select: { title: true },
          })
        ).map((x) => x.title);
      }
      if (
        coupon.appliesTo === CouponAppliesTo.PRODUCTS &&
        coupon.targetIds.length
      ) {
        productNames = (
          await this.prisma.product.findMany({
            where: { id: { in: coupon.targetIds } },
            select: { name: true },
          })
        ).map((x) => x.name);
      }
      const copy = formatCouponOfferCopy({
        code: coupon.code,
        label: coupon.label,
        type: coupon.type,
        value: coupon.value,
        minSubtotalPaise: coupon.minSubtotalPaise,
        usageLimit: coupon.usageLimit,
        startsAt: coupon.startsAt,
        endsAt: coupon.endsAt,
        appliesTo: coupon.appliesTo,
        autoApply: coupon.autoApply,
        marketName: coupon.market?.name,
        collectionTitles,
        productNames,
      });
      const cta = await this.ctaForCoupon(coupon);
      return {
        subject: copy.emailSubject,
        bodyText: copy.emailBody,
        couponId: coupon.id,
        saleWindowId: null,
        collectionId: null,
        ctaLabel: cta.ctaLabel,
        ctaHref: cta.ctaHref,
      };
    }
    if (params.type === AnnouncementType.COLLECTION) {
      if (!params.collectionId) {
        throw new BadRequestException('collectionId required');
      }
      const collection = await this.prisma.collection.findUnique({
        where: { id: params.collectionId },
        select: {
          id: true,
          title: true,
          periodCode: true,
          slug: true,
          subtitle: true,
          status: true,
        },
      });
      if (!collection) throw new NotFoundException('Collection not found');
      const token = collection.periodCode || collection.slug;
      const period = collection.periodCode ? ` (${collection.periodCode})` : '';
      return {
        subject: `${collection.title}${period} at YYEKAH`,
        bodyText: `Hello,\n\n${collection.title} is live${
          collection.subtitle ? ` — ${collection.subtitle}` : ''
        }.\n\nExplore the collection while it lasts.\n\n— YYEKAH`,
        couponId: null,
        saleWindowId: null,
        collectionId: collection.id,
        ctaLabel: 'Shop the collection',
        ctaHref: `/shop?collection=${encodeURIComponent(token)}`,
      };
    }
    if (params.type === AnnouncementType.SALE) {
      if (!params.saleWindowId) {
        throw new BadRequestException('saleWindowId required');
      }
      const sale = await this.prisma.saleWindow.findUnique({
        where: { id: params.saleWindowId },
      });
      if (!sale) throw new NotFoundException('Sale not found');
      const pct = sale.percentOff != null ? `${sale.percentOff}%` : 'special';
      return {
        subject: `${sale.name} — ${pct} at YYEKAH`,
        bodyText: `Hello,\n\n${sale.name} is on — enjoy ${pct} savings on selected pieces.\n\nVisit the shop while it lasts.\n\n— YYEKAH`,
        couponId: null,
        saleWindowId: sale.id,
        collectionId: null,
        ctaLabel: 'Shop the offer',
        ctaHref: '/shop?offer=1',
      };
    }
    return {
      subject: 'News from YYEKAH',
      bodyText:
        'Hello,\n\nWe have something new for you from the atelier.\n\n— YYEKAH',
      couponId: null,
      saleWindowId: null,
      collectionId: null,
      ctaLabel: 'Shop',
      ctaHref: '/shop',
    };
  }

  private async ctaForCoupon(coupon: {
    code: string;
    appliesTo: CouponAppliesTo;
    targetIds: string[];
  }): Promise<{ ctaLabel: string | null; ctaHref: string | null }> {
    switch (coupon.appliesTo) {
      case CouponAppliesTo.CUSTOMERS:
        return { ctaLabel: null, ctaHref: null };
      case CouponAppliesTo.PRODUCTS: {
        if (coupon.targetIds.length === 1) {
          const product = await this.prisma.product.findUnique({
            where: { id: coupon.targetIds[0] },
            select: { slug: true },
          });
          if (product?.slug) {
            return {
              ctaLabel: 'View the piece',
              ctaHref: `/product/${product.slug}`,
            };
          }
        }
        return {
          ctaLabel: 'Shop the offer',
          ctaHref: `/shop?offer=${encodeURIComponent(coupon.code)}`,
        };
      }
      case CouponAppliesTo.COLLECTION: {
        if (coupon.targetIds.length) {
          const col = await this.prisma.collection.findFirst({
            where: { id: { in: coupon.targetIds } },
            select: { periodCode: true, slug: true },
          });
          const token = col?.periodCode || col?.slug;
          if (token) {
            return {
              ctaLabel: 'Shop the collection',
              ctaHref: `/shop?collection=${encodeURIComponent(token)}`,
            };
          }
        }
        return {
          ctaLabel: 'Shop the offer',
          ctaHref: `/shop?offer=${encodeURIComponent(coupon.code)}`,
        };
      }
      default:
        return {
          ctaLabel: 'Shop the offer',
          ctaHref: `/shop?offer=${encodeURIComponent(coupon.code)}`,
        };
    }
  }

  async createAndSend(params: {
    type: AnnouncementType;
    subject: string;
    bodyText: string;
    couponId?: string | null;
    saleWindowId?: string | null;
    collectionId?: string | null;
    ctaLabel?: string | null;
    ctaHref?: string | null;
    emails?: string[] | null;
    createdBy?: string;
  }) {
    if (!params.subject.trim() || !params.bodyText.trim()) {
      throw new BadRequestException('Subject and body are required');
    }

    const ctaLabel = params.ctaLabel?.trim() || null;
    const ctaHrefRaw = params.ctaHref?.trim() || null;
    if ((ctaLabel && !ctaHrefRaw) || (!ctaLabel && ctaHrefRaw)) {
      throw new BadRequestException(
        'CTA label and URL must both be set, or both left empty',
      );
    }
    const ctaHref = ctaHrefRaw ? safeCampaignHref(ctaHrefRaw) : null;
    if (ctaHrefRaw && !ctaHref) {
      throw new BadRequestException(
        'CTA URL must be a /path or https://*.yyekah.com',
      );
    }

    const audience = await this.resolveSendAudience(params.emails ?? undefined, {
      couponId: params.couponId || undefined,
    });
    const recipients = audience.eligible;

    if (!recipients.length) {
      throw new BadRequestException(
        'No customers to email. Need shoppers with announcement emails on and a verified profile email (both required). Checkout email is only used for order receipts.',
      );
    }

    const campaign = await this.prisma.announcementCampaign.create({
      data: {
        type: params.type,
        subject: params.subject.trim(),
        bodyText: params.bodyText.trim(),
        couponId: params.couponId || null,
        saleWindowId: params.saleWindowId || null,
        collectionId: params.collectionId || null,
        ctaLabel,
        ctaHref,
        status: AnnouncementCampaignStatus.SENDING,
        total: recipients.length,
        createdBy: params.createdBy,
        startedAt: new Date(),
        deliveries: {
          create: recipients.map((r) => ({
            userId: r.userId,
            email: r.email,
            status: AnnouncementDeliveryStatus.PENDING,
          })),
        },
      },
    });

    // Process in background (fire-and-forget for Now)
    void this.processCampaign(campaign.id);

    return this.getCampaign(campaign.id);
  }

  private async processCampaign(campaignId: string) {
    const pending = await this.prisma.announcementDelivery.findMany({
      where: {
        campaignId,
        status: AnnouncementDeliveryStatus.PENDING,
      },
      orderBy: { createdAt: 'asc' },
    });
    const campaign = await this.prisma.announcementCampaign.findUnique({
      where: { id: campaignId },
    });
    if (!campaign) return;

    for (const row of pending) {
      const result = await this.notifications.sendAnnouncement({
        to: row.email,
        subject: campaign.subject,
        bodyText: campaign.bodyText,
        campaignId: campaign.id,
        ctaLabel: campaign.ctaLabel,
        ctaHref: campaign.ctaHref
          ? absoluteStorefrontHref(campaign.ctaHref)
          : null,
      });
      if (result.ok && !result.skipped) {
        await this.prisma.announcementDelivery.update({
          where: { id: row.id },
          data: {
            status: AnnouncementDeliveryStatus.SENT,
            sentAt: new Date(),
            errorMessage: null,
          },
        });
        await this.prisma.announcementCampaign.update({
          where: { id: campaignId },
          data: {
            sent: { increment: 1 },
            succeeded: { increment: 1 },
          },
        });
      } else {
        await this.prisma.announcementDelivery.update({
          where: { id: row.id },
          data: {
            status: AnnouncementDeliveryStatus.FAILED,
            errorMessage: result.skipped
              ? 'Announcement email disabled in Console → Email'
              : result.error || 'Send failed',
            sentAt: new Date(),
          },
        });
        await this.prisma.announcementCampaign.update({
          where: { id: campaignId },
          data: {
            sent: { increment: 1 },
            failed: { increment: 1 },
          },
        });
        void this.alerts
          .emit({
            type: 'announcement.failed',
            severity: 'danger',
            title: `Announcement failed · ${row.email}`,
            href: '/experience/campaigns',
            payload: { campaignId, deliveryId: row.id },
          })
          .catch(() => {});
      }
    }

    const final = await this.prisma.announcementCampaign.findUnique({
      where: { id: campaignId },
    });
    if (!final) return;
    await this.prisma.announcementCampaign.update({
      where: { id: campaignId },
      data: {
        status:
          final.failed > 0 && final.succeeded === 0
            ? AnnouncementCampaignStatus.FAILED
            : AnnouncementCampaignStatus.COMPLETED,
        completedAt: new Date(),
      },
    });
  }
}
