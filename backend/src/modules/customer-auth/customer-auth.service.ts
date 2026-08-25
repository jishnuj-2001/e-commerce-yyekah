import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StaffRole } from '@prisma/client';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  buildOrderTimeline,
  formatPaymentMethod,
} from '../orders/order-timeline.util';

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
  throw new BadRequestException('Enter a valid mobile number with country code');
}

function normalizeEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    throw new BadRequestException('Enter a valid email address');
  }
  return email;
}

function normalizePincode(raw: string): string {
  const pin = raw.replace(/\D/g, '');
  if (!/^[1-9]\d{5}$/.test(pin)) {
    throw new BadRequestException('Enter a valid 6-digit PIN code');
  }
  return pin;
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
  ) {}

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
    return this.config.get<string>('CUSTOMER_JWT_REFRESH_TTL') || '90d';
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

  async requestOtp(input: { email?: string; phone?: string }) {
    const channel = input.email ? 'email' : input.phone ? 'phone' : null;
    if (!channel) {
      throw new BadRequestException('Provide email or phone');
    }
    const destination =
      channel === 'email'
        ? normalizeEmail(input.email!)
        : normalizePhone(input.phone!);

    const code =
      this.config.get<string>('OTP_DEV_CODE') ||
      String(Math.floor(100000 + Math.random() * 900000));

    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await this.prisma.otpChallenge.deleteMany({
      where: { destination, channel },
    });
    await this.prisma.otpChallenge.create({
      data: {
        channel,
        destination,
        codeHash: this.hash(code),
        expiresAt,
      },
    });

    // Dev / staging-without-SMS: log OTP. Never send real SMS/email in local.
    this.logger.log(
      `[OTP:dev] ${channel}=${destination} code=${code} (valid 10m; use OTP_DEV_CODE to fix)`,
    );

    return {
      ok: true,
      channel,
      destination,
      expiresInSec: 600,
      /** Only returned when AUTH is in mock-friendly mode */
      devHint:
        this.config.get<string>('NODE_ENV') !== 'production'
          ? `Dev OTP: ${code} (or any code matching OTP_DEV_CODE)`
          : undefined,
    };
  }

  async verifyOtp(input: {
    email?: string;
    phone?: string;
    code: string;
  }) {
    const channel = input.email ? 'email' : input.phone ? 'phone' : null;
    if (!channel) throw new BadRequestException('Provide email or phone');
    const destination =
      channel === 'email'
        ? normalizeEmail(input.email!)
        : normalizePhone(input.phone!);

    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { destination, channel },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt < new Date()) {
      throw new UnauthorizedException('OTP expired — request a new one');
    }
    if (challenge.attempts >= 5) {
      throw new UnauthorizedException('Too many attempts — request a new OTP');
    }

    const fixed = this.config.get<string>('OTP_DEV_CODE');
    const ok =
      this.hash(input.code.trim()) === challenge.codeHash ||
      (fixed && input.code.trim() === fixed);

    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });

    if (!ok) {
      throw new UnauthorizedException('Incorrect OTP');
    }

    await this.prisma.otpChallenge.deleteMany({
      where: { destination, channel },
    });

    const existing =
      channel === 'email'
        ? await this.prisma.user.findUnique({ where: { email: destination } })
        : await this.prisma.user.findUnique({ where: { phone: destination } });

    const isNewUser = !existing;
    const user =
      existing ??
      (await this.prisma.user.create({
        data: {
          role: StaffRole.CUSTOMER,
          email: channel === 'email' ? destination : null,
          phone: channel === 'phone' ? destination : null,
          emailVerifiedAt: channel === 'email' ? new Date() : null,
          phoneVerifiedAt: channel === 'phone' ? new Date() : null,
        },
      }));

    if (existing) {
      await this.prisma.user.update({
        where: { id: existing.id },
        data:
          channel === 'email'
            ? { emailVerifiedAt: new Date() }
            : { phoneVerifiedAt: new Date() },
      });
    }

    return { ...this.issueTokenPair(user), isNewUser };
  }

  async refreshSession(refreshToken: string) {
    if (!refreshToken?.trim()) {
      throw new UnauthorizedException('Refresh token required');
    }
    let payload: { sub?: string; typ?: string };
    try {
      payload = jwt.verify(refreshToken, this.jwtSecret()) as {
        sub?: string;
        typ?: string;
      };
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    if (payload.typ !== 'customer_refresh' || !payload.sub) {
      throw new UnauthorizedException('Invalid refresh token');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.role !== StaffRole.CUSTOMER) {
      throw new UnauthorizedException('User not found');
    }
    return this.issueTokenPair(user);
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
      // Phone set via login OTP historically; treat as verified until timestamp backfilled on next login.
      phoneVerified: Boolean(user.phoneVerifiedAt) || Boolean(user.phone),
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
    const current = await this.prisma.user.findUnique({ where: { id: userId } });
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
      const next = data.phone.trim() ? normalizePhone(data.phone) : null;
      if (next && next !== current.phone) {
        throw new BadRequestException(
          'Verify the new mobile with OTP before saving',
        );
      }
    }

    return this.prisma.user.update({
      where: { id: userId },
      data: patch,
      include: { addresses: true },
    }).then((user) => ({
      id: user.id,
      email: user.email,
      phone: user.phone,
      name: user.name,
      emailVerified: Boolean(user.emailVerifiedAt),
      phoneVerified: Boolean(user.phoneVerifiedAt),
      announceEmailOptIn: user.announceEmailOptIn,
      addresses: user.addresses,
    }));
  }

  /** Authenticated: send OTP to a new email/phone before linking. */
  async requestContactOtp(
    userId: string,
    input: { email?: string; phone?: string },
  ) {
    const channel = input.email ? 'email' : input.phone ? 'phone' : null;
    if (!channel) throw new BadRequestException('Provide email or phone');

    const destination =
      channel === 'email'
        ? normalizeEmail(input.email!)
        : normalizePhone(input.phone!);

    const current = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!current) throw new UnauthorizedException('User not found');

    if (channel === 'email' && current.email === destination) {
      throw new BadRequestException('This email is already on your account');
    }
    if (channel === 'phone' && current.phone === destination) {
      throw new BadRequestException('This mobile is already on your account');
    }

    const taken =
      channel === 'email'
        ? await this.prisma.user.findFirst({
            where: { email: destination, NOT: { id: userId } },
          })
        : await this.prisma.user.findFirst({
            where: { phone: destination, NOT: { id: userId } },
          });
    if (taken) {
      throw new BadRequestException(
        channel === 'email'
          ? 'Email already linked to another account'
          : 'Mobile already linked to another account',
      );
    }

    return this.requestOtp(
      channel === 'email' ? { email: destination } : { phone: destination },
    );
  }

  /** Authenticated: confirm OTP and attach email/phone as verified. */
  async verifyContactOtp(
    userId: string,
    input: { email?: string; phone?: string; code: string },
  ) {
    const channel = input.email ? 'email' : input.phone ? 'phone' : null;
    if (!channel) throw new BadRequestException('Provide email or phone');
    if (!input.code?.trim()) throw new BadRequestException('OTP is required');

    const destination =
      channel === 'email'
        ? normalizeEmail(input.email!)
        : normalizePhone(input.phone!);

    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { destination, channel },
      orderBy: { createdAt: 'desc' },
    });
    if (!challenge || challenge.expiresAt < new Date()) {
      throw new UnauthorizedException('OTP expired — request a new one');
    }
    if (challenge.attempts >= 5) {
      throw new UnauthorizedException('Too many attempts — request a new OTP');
    }

    const fixed = this.config.get<string>('OTP_DEV_CODE');
    const ok =
      this.hash(input.code.trim()) === challenge.codeHash ||
      (fixed && input.code.trim() === fixed);

    await this.prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });

    if (!ok) throw new UnauthorizedException('Incorrect OTP');

    await this.prisma.otpChallenge.deleteMany({
      where: { destination, channel },
    });

    const taken =
      channel === 'email'
        ? await this.prisma.user.findFirst({
            where: { email: destination, NOT: { id: userId } },
          })
        : await this.prisma.user.findFirst({
            where: { phone: destination, NOT: { id: userId } },
          });
    if (taken) {
      throw new BadRequestException(
        channel === 'email'
          ? 'Email already linked to another account'
          : 'Mobile already linked to another account',
      );
    }

    const user = await this.prisma.user.update({
      where: { id: userId },
      data:
        channel === 'email'
          ? { email: destination, emailVerifiedAt: new Date() }
          : { phone: destination, phoneVerifiedAt: new Date() },
      include: { addresses: { orderBy: { isDefault: 'desc' } } },
    });

    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      name: user.name,
      emailVerified: Boolean(user.emailVerifiedAt),
      phoneVerified: Boolean(user.phoneVerifiedAt),
      addresses: user.addresses,
    };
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
      },
      orderBy: { createdAt: 'desc' },
    });

    return orders.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      email: order.email,
      phone: order.phone,
      totalPaise: order.totalPaise,
      subtotalPaise: order.subtotalPaise,
      shippingPaise: order.shippingPaise,
      discountPaise: order.discountPaise,
      paymentMethod: order.paymentMethod,
      paymentLabel: formatPaymentMethod(order.paymentMethod, order.status),
      refundStatus: order.refundStatus,
      refundAmountPaise: order.refundAmountPaise,
      refundedAt: order.refundedAt,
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
      timeline: buildOrderTimeline(order),
      items: order.items.map((i) => ({
        id: i.id,
        productId:
          i.productId || i.variant?.productId || i.variant?.product?.id || null,
        productName: i.productName,
        imageUrl: i.imageUrl || i.variant?.product?.images?.[0]?.url || null,
        size: i.size,
        quantity: i.quantity,
        unitPaise: i.unitPaise,
        variantId: i.variantId,
      })),
    }));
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
      type?: string;
      isDefault?: boolean;
    },
  ) {
    const fullName = requireNonEmpty(data.fullName, 'Full name');
    const phone = normalizePhone(data.phone);
    const addressLine1 = requireNonEmpty(data.addressLine1, 'Address line 1');
    const city = requireNonEmpty(data.city, 'City');
    const state = requireNonEmpty(data.state, 'State');
    const pincode = normalizePincode(data.pincode);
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
