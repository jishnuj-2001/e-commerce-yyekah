import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AnnouncementCampaignStatus,
  AnnouncementDeliveryStatus,
  AnnouncementType,
  CouponType,
  StaffRole,
} from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AlertsService } from '../alerts/alerts.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly alerts: AlertsService,
  ) {}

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
  }) {
    if (params.type === AnnouncementType.COUPON) {
      if (!params.couponId) {
        throw new BadRequestException('couponId required');
      }
      const coupon = await this.prisma.coupon.findUnique({
        where: { id: params.couponId },
      });
      if (!coupon) throw new NotFoundException('Coupon not found');
      const off =
        coupon.type === CouponType.PERCENT
          ? `${coupon.value}% off`
          : `₹${(coupon.value / 100).toFixed(0)} off`;
      return {
        subject: `${coupon.code} — ${off} at YYEKAH`,
        bodyText: `Hello,\n\nUse code ${coupon.code} for ${off} on your next order at YYEKAH.\n\nShop now and treat yourself to something lasting.\n\n— YYEKAH`,
        couponId: coupon.id,
        saleWindowId: null,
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
      };
    }
    return {
      subject: 'News from YYEKAH',
      bodyText:
        'Hello,\n\nWe have something new for you from the atelier.\n\n— YYEKAH',
      couponId: null,
      saleWindowId: null,
    };
  }

  async createAndSend(params: {
    type: AnnouncementType;
    subject: string;
    bodyText: string;
    couponId?: string | null;
    saleWindowId?: string | null;
    createdBy?: string;
  }) {
    if (!params.subject.trim() || !params.bodyText.trim()) {
      throw new BadRequestException('Subject and body are required');
    }

    const audience = await this.prisma.user.findMany({
      where: {
        role: StaffRole.CUSTOMER,
        announceEmailOptIn: true,
        email: { not: null },
      },
      select: { id: true, email: true },
    });
    const recipients = audience.filter(
      (u): u is { id: string; email: string } => !!u.email?.includes('@'),
    );

    const campaign = await this.prisma.announcementCampaign.create({
      data: {
        type: params.type,
        subject: params.subject.trim(),
        bodyText: params.bodyText.trim(),
        couponId: params.couponId || null,
        saleWindowId: params.saleWindowId || null,
        status: AnnouncementCampaignStatus.SENDING,
        total: recipients.length,
        createdBy: params.createdBy,
        startedAt: new Date(),
        deliveries: {
          create: recipients.map((r) => ({
            userId: r.id,
            email: r.email.trim().toLowerCase(),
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
      });
      if (result.ok) {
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
            errorMessage: result.error || 'Send failed',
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
            href: '/announcements',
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
