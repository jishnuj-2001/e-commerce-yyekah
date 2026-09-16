import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, StaffRole } from '@prisma/client';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  buildOrderTimeline,
  appendReturnCareEvents,
  formatPaymentMethod,
} from '../orders/order-timeline.util';
import { formatRefundBreakupText } from '../orders/pack-refund.util';
import type { PackRefundBreakup } from '../orders/pack-refund.util';
import { NotificationsService } from '../notifications/notifications.service';
import { EmailRateLimitService } from '../notifications/email-rate-limit.service';
import { CustomerCognitoService } from '../../common/auth/customer-cognito.service';
import { ProviderRuntimeService } from '../providers/provider-runtime.service';
import {
  normalizeCountryCode,
  normalizePostalCode,
  assertPhoneMatchesCountry,
} from '../orders/checkout-market.util';
import { MarketResolutionService } from '../markets/market-resolution.service';

function isTestOtpFlag(raw: string | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
}

function formatCustomerRefundDetail(
  refundStatus: string | null | undefined,
  refundAmountPaise: number | null | undefined,
  breakups: unknown[],
): string | null {
  const amt =
    refundAmountPaise != null
      ? `₹${(refundAmountPaise / 100).toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      : null;
  const parsed = breakups
    .map((b) => b as PackRefundBreakup)
    .filter((b) => b && typeof b.totalPaise === 'number');
  if (parsed.length === 1) {
    const line = formatRefundBreakupText(parsed[0]);
    if (refundStatus === 'COMPLETED') {
      return `${line} refunded to your original payment method.`;
    }
    return `Refund pending Finance · ${line}. Paid to your original payment method once approved.`;
  }
  if (parsed.length > 1) {
    const parts = parsed.map((b) => formatRefundBreakupText(b)).join('; ');
    return amt ? `Total ${amt}: ${parts}` : parts;
  }
  return null;
}

function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  // Prefer full E.164 when provided (+cc + national)
  if (trimmed.startsWith('+')) {
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 15) {
      // India: keep strict mobile rule
      if (digits.startsWith('91')) {
        if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
        throw new BadRequestException(
          'Enter a valid 10-digit Indian mobile number',
        );
      }
      return `+${digits}`;
    }
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && /^91[6-9]\d{9}$/.test(digits)) {
    return `+${digits}`;
  }
  throw new BadRequestException(
    'Enter a valid mobile number with country code',
  );
}

function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new BadRequestException('Enter a valid email address');
  }
  return email;
}

function requireNonEmpty(value: string, label: string): string {
  const v = value?.trim();
  if (!v) throw new BadRequestException(`${label} is required`);
  return v;
}

@Injectable()
export class CustomerAuthService {
  private readonly logger = new Logger(CustomerAuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly emailRateLimit: EmailRateLimitService,
    private readonly customerCognito: CustomerCognitoService,
    private readonly markets: MarketResolutionService,
    private readonly runtime: ProviderRuntimeService,
  ) {}

  private async isTestOtpMode(): Promise<boolean> {
    await this.runtime.assertEnabled('auth');
    return this.runtime.current().auth.mode === 'test';
  }

  private sixDigitCode() {
    return String(Math.floor(100000 + Math.random() * 900000));
  }

  private hash(code: string) {
    return crypto.createHash('sha256').update(code).digest('hex');
  }

  private jwtSecret() {
    return (
      this.config.get<string>('CUSTOMER_JWT_SECRET') ||
      'yyekah-dev-customer-secret-change-me'
    );
  }

  private accessExpiresIn() {
    return this.config.get<string>('CUSTOMER_JWT_ACCESS_TTL') || '1h';
  }

  private refreshExpiresIn() {
    return this.config.get<string>('CUSTOMER_JWT_REFRESH_TTL') || '14d';
  }

  private signAccessToken(user: {
    id: string;
    email: string | null;
    phone: string | null;
  }) {
    return jwt.sign(
      {
        sub: user.id,
        email: user.email ?? undefined,
        phone: user.phone ?? undefined,
        role: StaffRole.CUSTOMER,
        typ: 'customer',
      },
      this.jwtSecret(),
      { expiresIn: this.accessExpiresIn() as jwt.SignOptions['expiresIn'] },
    );
  }

  private signRefreshToken(user: { id: string }) {
    return jwt.sign(
      {
        sub: user.id,
        typ: 'customer_refresh',
      },
      this.jwtSecret(),
      { expiresIn: this.refreshExpiresIn() as jwt.SignOptions['expiresIn'] },
    );
  }

  private issueTokenPair(user: {
    id: string;
    email: string | null;
    phone: string | null;
    name?: string | null;
  }) {
    return {
      accessToken: this.signAccessToken(user),
      refreshToken: this.signRefreshToken(user),
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        name: user.name ?? null,
      },
    };
  }

  private async assertOtpCode(
    challenge: {
      id: string;
      codeHash: string;
      provider: string | null;
      providerReqId: string | null;
    },
    code: string,
  ) {
    const trimmed = code.trim();
    if (!trimmed) throw new UnauthorizedException('OTP is required');

    if (this.hash(trimmed) !== challenge.codeHash) {
      throw new UnauthorizedException(
        "That code isn't right. Please try again.",
      );
    }
  }

  async peekOtpQuota(input: { email?: string }) {
    if (!input.email?.trim()) {
      throw new BadRequestException('Enter a valid email address');
    }
    return this.emailRateLimit.getOtpQuota(normalizeEmail(input.email));
  }

  /**
   * Record a Cognito/Brevo OTP that actually went out (not an HTTP/Cognito call).
   * Deduped so Lambda + storefront can both confirm the same send.
   */
  async recordOtpEmailSent(input: { email?: string }) {
    if (!input.email?.trim()) {
      throw new BadRequestException('Enter a valid email address');
    }
    return this.emailRateLimit.recordOtpEmailSent(normalizeEmail(input.email), {
      source: 'cognito-brevo',
    });
  }

  async requestOtp(input: { email?: string }) {
    if (!(await this.isTestOtpMode())) {
      throw new BadRequestException(
        'Storefront uses Cognito email OTP — set STOREFRONT_TEST_AUTH=true only for the API OTP path',
      );
    }
    if (!input.email?.trim()) {
      throw new BadRequestException('Email is required');
    }
    const destination = normalizeEmail(input.email);
    const channel = 'email';

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await this.prisma.otpChallenge.deleteMany({
      where: { destination, channel: 'email' },
    });

    await this.emailRateLimit.assertOtpEmailAllowed(destination);
    const code = this.sixDigitCode();
    const codeHash = this.hash(code);
    const result = await this.notifications.sendEmailOtp({
      to: destination,
      code,
    });
    if (!result.ok) {
      throw new BadRequestException(
        result.error ||
          'Could not email OTP via Brevo. Check BREVO_API_KEY and EMAIL_TRANSPORT.',
      );
    }
    if (result.skipped) {
      throw new BadRequestException(
        'Outbound email is paused — contact support.',
      );
    }
    const delivery: 'brevo' | 'mock' = result.mock ? 'mock' : 'brevo';
    this.logger.log(
      `[OTP] email=${destination} sent via ${delivery} (valid 10m)`,
    );

    await this.prisma.otpChallenge.create({
      data: {
        channel,
        destination,
        codeHash,
        expiresAt,
        provider: null,
        providerReqId: result.providerId ?? null,
      },
    });

    const quota = await this.emailRateLimit.getOtpQuota(destination);
    return {
      ok: true,
      channel,
      destination,
      expiresInSec: 600,
      emailed: true,
      delivery,
      testMode: true,
      quota,
    };
  }

  async verifyOtp(input: { email?: string; code: string }) {
    if (!(await this.isTestOtpMode())) {
      throw new BadRequestException(
        'Storefront uses Cognito email OTP — set STOREFRONT_TEST_AUTH=true only for the API OTP path',
      );
    }
    if (!input.email?.trim())
      throw new BadRequestException('Email is required');
    const channel = 'email';
    const destination = normalizeEmail(input.email);

    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { destination, channel: 'email' },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt < new Date()) {
      throw new UnauthorizedException(
        'This code has expired. Request a new one.',
      );
    }
    if (challenge.attempts >= 5) {
      throw new UnauthorizedException('Too many attempts. Request a new code.');
    }

    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });

    try {
      await this.assertOtpCode(challenge, input.code);
    } catch (e) {
      if (e instanceof UnauthorizedException) {
        throw e;
      }
      throw new UnauthorizedException((e as Error).message);
    }

    await this.prisma.otpChallenge.deleteMany({
      where: { destination, channel: 'email' },
    });

    const existing = await this.prisma.user.findUnique({
      where: { email: destination },
    });

    const isNewUser = !existing;
    const user =
      existing ??
      (await this.prisma.user.create({
        data: {
          role: StaffRole.CUSTOMER,
          email: destination,
          emailVerifiedAt: new Date(),
        },
      }));

    if (existing) {
      await this.prisma.user.update({
        where: { id: existing.id },
        data: { emailVerifiedAt: new Date() },
      });
    }

    return { ...this.issueTokenPair(user), isNewUser };
  }

  private async resolveCustomerForCognitoLogin(
    sub: string,
    email: string | null,
  ): Promise<{
    user: {
      id: string;
      email: string | null;
      phone: string | null;
      name: string | null;
    };
    isNewUser: boolean;
  }> {
    const byCustomerSub = await this.prisma.user.findFirst({
      where: { customerCognitoSub: sub },
    });
    if (byCustomerSub) {
      const user = await this.prisma.user.update({
        where: { id: byCustomerSub.id },
        data: {
          emailVerifiedAt: byCustomerSub.emailVerifiedAt ?? new Date(),
          ...(email && !byCustomerSub.email ? { email } : {}),
        },
      });
      return { user, isNewUser: false };
    }

    // Legacy rows: customer pool sub stored on cognitoSub before customerCognitoSub existed
    const legacyCustomer = await this.prisma.user.findFirst({
      where: { cognitoSub: sub, role: StaffRole.CUSTOMER },
    });
    if (legacyCustomer) {
      const user = await this.prisma.user.update({
        where: { id: legacyCustomer.id },
        data: {
          customerCognitoSub: sub,
          cognitoSub: null,
          emailVerifiedAt: legacyCustomer.emailVerifiedAt ?? new Date(),
          ...(email && !legacyCustomer.email ? { email } : {}),
        },
      });
      return { user, isNewUser: false };
    }

    if (email) {
      const byEmail = await this.prisma.user.findUnique({ where: { email } });
      if (byEmail) {
        if (byEmail.role !== StaffRole.CUSTOMER) {
          throw new ConflictException(
            'Could not link this Cognito account — contact support.',
          );
        }
        const user = await this.prisma.user.update({
          where: { id: byEmail.id },
          data: {
            customerCognitoSub: sub,
            emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(),
          },
        });
        return { user, isNewUser: false };
      }
    }

    try {
      const user = await this.prisma.user.create({
        data: {
          role: StaffRole.CUSTOMER,
          customerCognitoSub: sub,
          email,
          emailVerifiedAt: email ? new Date() : undefined,
        },
      });
      return { user, isNewUser: true };
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(
          'Could not link this Cognito account — contact support.',
        );
      }
      throw e;
    }
  }

  async completeCognitoLogin(input: {
    idToken: string;
    refreshToken?: string;
  }) {
    if (await this.isTestOtpMode()) {
      throw new BadRequestException(
        'Cognito login disabled when STOREFRONT_TEST_AUTH=true',
      );
    }
    const payload = await this.customerCognito.verifyIdToken(input.idToken);
    const email = payload.email ? normalizeEmail(payload.email) : null;
    const { user, isNewUser } = await this.resolveCustomerForCognitoLogin(
      payload.sub,
      email,
    );

    return { ...this.issueTokenPair(user), isNewUser };
  }

  async refreshSession(refreshToken: string) {
    if (!refreshToken?.trim()) {
      throw new UnauthorizedException('Refresh token required');
    }

    try {
      const payload = jwt.verify(refreshToken, this.jwtSecret()) as {
        sub?: string;
        typ?: string;
      };
      if (payload.typ === 'customer_refresh' && payload.sub) {
        const user = await this.prisma.user.findUnique({
          where: { id: payload.sub },
        });
        if (!user || user.role !== StaffRole.CUSTOMER) {
          throw new UnauthorizedException('User not found');
        }
        return this.issueTokenPair(user);
      }
    } catch (e) {
      if (e instanceof UnauthorizedException) throw e;
    }

    if (!(await this.isTestOtpMode())) {
      const pair = await this.customerCognito.refreshSession(refreshToken);
      const idPayload = await this.customerCognito.verifyIdToken(
        pair.accessToken,
      );
      const email = idPayload.email ? normalizeEmail(idPayload.email) : null;
      const { user } = await this.resolveCustomerForCognitoLogin(
        idPayload.sub,
        email,
      );
      return this.issueTokenPair(user);
    }

    throw new UnauthorizedException('Invalid or expired refresh token');
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { addresses: { orderBy: { isDefault: 'desc' } } },
    });
    if (!user) throw new UnauthorizedException('User not found');
    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      name: user.name,
      emailVerified: Boolean(user.emailVerifiedAt),
      announceEmailOptIn: user.announceEmailOptIn,
      addresses: user.addresses,
    };
  }

  async updateProfile(
    userId: string,
    data: {
      name?: string;
      email?: string;
      phone?: string;
      announceEmailOptIn?: boolean;
    },
  ) {
    const current = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!current) throw new UnauthorizedException('User not found');

    const patch: {
      name?: string | null;
      announceEmailOptIn?: boolean;
    } = {};
    if (data.name !== undefined) patch.name = data.name.trim() || null;
    if (data.announceEmailOptIn !== undefined) {
      patch.announceEmailOptIn = Boolean(data.announceEmailOptIn);
    }

    // Email / phone must be linked via OTP verify — never set raw on PATCH.
    if (data.email !== undefined) {
      const next = data.email.trim() ? normalizeEmail(data.email) : null;
      if (next && next !== current.email) {
        throw new BadRequestException(
          'Verify the new email with OTP before saving',
        );
      }
    }
    if (data.phone !== undefined) {
      throw new BadRequestException(
        'Profile mobile is not linked via account settings — use delivery phone on addresses.',
      );
    }

    return this.prisma.user
      .update({
        where: { id: userId },
        data: patch,
        include: { addresses: true },
      })
      .then((user) => ({
        id: user.id,
        email: user.email,
        phone: user.phone,
        name: user.name,
        emailVerified: Boolean(user.emailVerifiedAt),
        announceEmailOptIn: user.announceEmailOptIn,
        addresses: user.addresses,
      }));
  }

  /** Authenticated: send OTP to a new email/phone before linking. */
  async requestContactOtp(userId: string, input: { email?: string }) {
    if (!input.email?.trim())
      throw new BadRequestException('Email is required');

    const destination = normalizeEmail(input.email);

    const current = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!current) throw new UnauthorizedException('User not found');

    if (current.email === destination) {
      throw new BadRequestException('This email is already on your account');
    }

    const taken = await this.prisma.user.findFirst({
      where: { email: destination, NOT: { id: userId } },
    });
    if (taken) {
      throw new BadRequestException('Email already linked to another account');
    }

    return this.requestOtp({ email: destination });
  }

  async verifyContactOtp(
    userId: string,
    input: { email?: string; code: string },
  ) {
    if (!input.email?.trim())
      throw new BadRequestException('Email is required');
    if (!input.code?.trim()) throw new BadRequestException('OTP is required');

    const destination = normalizeEmail(input.email);

    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { destination, channel: 'email' },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt < new Date()) {
      throw new UnauthorizedException(
        'This code has expired. Request a new one.',
      );
    }
    if (challenge.attempts >= 5) {
      throw new UnauthorizedException('Too many attempts. Request a new code.');
    }

    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });

    try {
      await this.assertOtpCode(challenge, input.code);
    } catch (e) {
      if (e instanceof UnauthorizedException) {
        throw e;
      }
      throw new UnauthorizedException((e as Error).message);
    }

    await this.prisma.otpChallenge.deleteMany({
      where: { destination, channel: 'email' },
    });

    const taken = await this.prisma.user.findFirst({
      where: { email: destination, NOT: { id: userId } },
    });
    if (taken) {
      throw new BadRequestException('Email already linked to another account');
    }

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { email: destination, emailVerifiedAt: new Date() },
      include: { addresses: { orderBy: { isDefault: 'desc' } } },
    });

    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      name: user.name,
      emailVerified: Boolean(user.emailVerifiedAt),
      addresses: user.addresses,
    };
  }

  async getEngagementHints(userId: string) {
    const settings = await this.prisma.storeSettings.findUnique({
      where: { id: 'default' },
      select: { reviewsEnabled: true },
    });
    if (settings && settings.reviewsEnabled === false) {
      return { review: null as null };
    }

    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const orders = await this.prisma.order.findMany({
      where: {
        userId,
        deliveredAt: { gte: since },
      },
      orderBy: { deliveredAt: 'desc' },
      take: 8,
      select: {
        orderNumber: true,
        items: {
          select: {
            productId: true,
            productName: true,
            variant: {
              select: {
                product: { select: { id: true, name: true, slug: true } },
              },
            },
          },
        },
      },
    });

    for (const order of orders) {
      for (const item of order.items) {
        const productId = item.productId || item.variant?.product?.id;
        if (!productId) continue;
        const alreadyReviewed = await this.prisma.productReview.findFirst({
          where: { productId, userId },
          select: { id: true },
        });
        if (alreadyReviewed) continue;
        const productName =
          item.variant?.product?.name?.trim() || item.productName;
        const productSlug = item.variant?.product?.slug?.trim() || productId;
        return {
          review: {
            productId,
            productName,
            productSlug,
            orderNumber: order.orderNumber,
          },
        };
      }
    }

    return { review: null as null };
  }

  async listOrders(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');
    const orders = await this.prisma.order.findMany({
      where: {
        OR: [
          { userId },
          ...(user.email
            ? [{ email: { equals: user.email, mode: 'insensitive' as const } }]
            : []),
        ],
      },
      include: {
        items: {
          include: {
            variant: {
              include: {
                product: {
                  include: {
                    images: { orderBy: { sortOrder: 'asc' }, take: 1 },
                  },
                },
              },
            },
          },
        },
        statusEvents: { orderBy: { createdAt: 'asc' } },
        fulfillmentPacks: {
          include: {
            warehouse: {
              select: {
                id: true,
                code: true,
                name: true,
                city: true,
                pincode: true,
              },
            },
            lines: { include: { orderItem: true } },
            shipment: {
              select: {
                awbCode: true,
                courierName: true,
              },
            },
          },
          orderBy: { sequence: 'asc' },
        },
        supportTickets: {
          where: {
            type: { in: ['REFUND_REQUEST', 'RETURN'] },
          },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            ticketNumber: true,
            type: true,
            category: true,
            refundSource: true,
            status: true,
            refundAmountPaise: true,
            refundBreakupJson: true,
            message: true,
            createdAt: true,
            updatedAt: true,
            approvedAt: true,
            receivedAt: true,
            returnLabelAwb: true,
            rvpStatus: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return orders.map((order) => {
      const returnTickets = order.supportTickets.filter(
        (t) => t.type === 'RETURN',
      );
      const refundTickets = order.supportTickets.filter(
        (t) =>
          t.type === 'REFUND_REQUEST' ||
          (t.type === 'RETURN' &&
            (t.refundAmountPaise != null || t.refundBreakupJson != null)),
      );
      const refunds = refundTickets.map((t) => ({
        id: t.id,
        ticketNumber: t.ticketNumber,
        type: t.type,
        category: t.category,
        refundSource: t.refundSource,
        status: t.status,
        refundAmountPaise: t.refundAmountPaise,
        breakup: t.refundBreakupJson ?? null,
        message: t.message,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      }));
      const pendingBreakups = refunds
        .filter((r) => r.status === 'OPEN' || r.status === 'IN_PROGRESS')
        .map((r) => r.breakup)
        .filter(Boolean);
      const anyBreakup = refunds.map((r) => r.breakup).filter(Boolean);
      const refundDetail = formatCustomerRefundDetail(
        order.refundStatus,
        order.refundAmountPaise,
        (pendingBreakups.length ? pendingBreakups : anyBreakup) as Record<
          string,
          unknown
        >[],
      );

      const timeline = appendReturnCareEvents(
        buildOrderTimeline({
          ...order,
          refundDetail,
        }),
        returnTickets,
      );

      return {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        email: order.email,
        phone: order.phone,
        totalPaise: order.totalPaise,
        subtotalPaise: order.subtotalPaise,
        shippingPaise: order.shippingPaise,
        discountPaise: order.discountPaise,
        couponCode: order.couponCode,
        paymentMethod: order.paymentMethod,
        paymentLabel: formatPaymentMethod(order.paymentMethod, order.status),
        refundStatus: order.refundStatus,
        refundAmountPaise: order.refundAmountPaise,
        refundedAt: order.refundedAt,
        refunds,
        invoiceUrl: order.invoiceUrl,
        shippingName: order.shippingName,
        shippingLine1: order.shippingLine1,
        shippingLine2: order.shippingLine2,
        shippingCity: order.shippingCity,
        shippingState: order.shippingState,
        shippingPincode: order.shippingPincode,
        trackingNumber: order.trackingNumber,
        courier: order.courier,
        createdAt: order.createdAt,
        timeline,
        packs: order.fulfillmentPacks.map((p) => ({
          id: p.id,
          sequence: p.sequence,
          label: `Pack ${String.fromCharCode(64 + p.sequence)}`,
          status: p.status,
          estimatedDays: p.estimatedDays,
          shippingPaise: p.shippingPaise,
          awbCode: p.awbCode,
          exceptionNote: p.exceptionNote,
          warehouse: p.warehouse,
          shipment: p.shipment
            ? {
                awbCode: p.shipment.awbCode,
                courierName: p.shipment.courierName,
              }
            : null,
          items: p.lines.map((l) => ({
            id: l.orderItem.id,
            productId: l.orderItem.productId,
            productName: l.orderItem.productName,
            imageUrl: l.orderItem.imageUrl,
            size: l.orderItem.size,
            quantity: l.quantity,
            failedQty: l.failedQty ?? 0,
            failReason: l.failReason ?? null,
            unitPaise: l.orderItem.unitPaise,
          })),
        })),
        items: order.items.map((i) => ({
          id: i.id,
          productId:
            i.productId ||
            i.variant?.productId ||
            i.variant?.product?.id ||
            null,
          productName: i.productName,
          imageUrl: i.imageUrl || i.variant?.product?.images?.[0]?.url || null,
          size: i.size,
          quantity: i.quantity,
          unitPaise: i.unitPaise,
          variantId: i.variantId,
        })),
      };
    });
  }

  async getOrder(userId: string, orderNumber: string) {
    const orders = await this.listOrders(userId);
    const order = orders.find((o) => o.orderNumber === orderNumber);
    if (!order) throw new BadRequestException('Order not found');
    return order;
  }

  async listAddresses(userId: string) {
    return this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
    });
  }

  async upsertAddress(
    userId: string,
    data: {
      id?: string;
      fullName: string;
      phone: string;
      addressLine1: string;
      addressLine2?: string;
      city: string;
      state: string;
      pincode: string;
      countryCode?: string;
      type?: string;
      isDefault?: boolean;
    },
  ) {
    const fullName = requireNonEmpty(data.fullName, 'Full name');
    const phone = normalizePhone(data.phone);
    const addressLine1 = requireNonEmpty(data.addressLine1, 'Address line 1');
    const city = requireNonEmpty(data.city, 'City');
    const state = requireNonEmpty(data.state, 'State / region');
    const countryCode = normalizeCountryCode(data.countryCode || 'IN');
    await this.markets.assertCountryShippable(countryCode);
    const pincode = normalizePostalCode(data.pincode, countryCode);
    assertPhoneMatchesCountry(phone, countryCode);
    const addressLine2 = data.addressLine2?.trim() || null;
    const type = data.type?.trim() || 'Home';

    if (data.isDefault) {
      await this.prisma.address.updateMany({
        where: { userId },
        data: { isDefault: false },
      });
    }
    if (data.id) {
      const existing = await this.prisma.address.findFirst({
        where: { id: data.id, userId },
      });
      if (!existing) throw new BadRequestException('Address not found');
      return this.prisma.address.update({
        where: { id: data.id },
        data: {
          fullName,
          phone,
          addressLine1,
          addressLine2,
          city,
          state,
          pincode,
          countryCode,
          type,
          isDefault: data.isDefault ?? false,
        },
      });
    }
    return this.prisma.address.create({
      data: {
        userId,
        fullName,
        phone,
        addressLine1,
        addressLine2,
        city,
        state,
        pincode,
        countryCode,
        type,
        isDefault: data.isDefault ?? false,
      },
    });
  }

  async deleteAddress(userId: string, id: string) {
    await this.prisma.address.deleteMany({ where: { id, userId } });
    return { ok: true };
  }
}
