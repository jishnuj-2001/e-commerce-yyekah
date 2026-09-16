import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { ProviderRuntimeService } from '../providers/provider-runtime.service';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Razorpay = require('razorpay');

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private client: InstanceType<typeof Razorpay> | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly runtime: ProviderRuntimeService,
  ) {
    const keyId = this.config.get<string>('RAZORPAY_KEY_ID');
    const keySecret = this.config.get<string>('RAZORPAY_KEY_SECRET');
    if (keyId && keySecret) {
      this.client = new Razorpay({ key_id: keyId, key_secret: keySecret });
    }
  }

  paymentsDisabled(): boolean {
    const state = this.runtime.current().payments;
    if (!state.enabled || state.mode === 'disabled') return true;
    if (this.config.get<string>('PAYMENTS_DISABLED') === 'true') {
      return true;
    }
    return !this.client;
  }

  /** Console settings → Payments status panel. */
  adminStatus() {
    const paymentsDisabled = this.paymentsDisabled();
    const keyId = this.config.get<string>('RAZORPAY_KEY_ID')?.trim() || '';
    const keySecret =
      this.config.get<string>('RAZORPAY_KEY_SECRET')?.trim() || '';
    const configured =
      Boolean(keyId && keySecret) &&
      !keyId.includes('replace-me') &&
      keyId.length > 8;

    let mode: 'test' | 'live' | null = null;
    if (keyId.startsWith('rzp_live_')) mode = 'live';
    else if (keyId.startsWith('rzp_test_')) mode = 'test';

    const maskedKeyId =
      keyId.length > 12
        ? `${keyId.slice(0, 8)}…${keyId.slice(-4)}`
        : keyId || null;

    return {
      configured,
      mode,
      paymentsDisabled,
      keyIdPrefix: keyId ? keyId.split('_').slice(0, 2).join('_') : null,
      maskedKeyId,
      webhookSecretConfigured: Boolean(
        this.config.get<string>('RAZORPAY_WEBHOOK_SECRET')?.trim(),
      ),
      runtime: this.runtime.current(),
    };
  }

  getPublicKeyId(): string | null {
    if (this.paymentsDisabled()) return null;
    return this.config.get<string>('RAZORPAY_KEY_ID') || null;
  }

  async createRazorpayOrder(params: {
    amountPaise: number;
    currency?: string;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<{ id: string; amount: number; currency: string }> {
    await this.runtime.assertEnabled('payments');
    if (!this.client) {
      throw new Error('Razorpay is not configured');
    }
    const currency = (params.currency || 'INR').toUpperCase();
    const order = await this.client.orders.create({
      amount: params.amountPaise,
      currency,
      receipt: params.receipt.slice(0, 40),
      notes: params.notes,
    });
    return {
      id: order.id as string,
      amount: Number(order.amount),
      currency: order.currency as string,
    };
  }

  /** Shopify-like invoice: hosted Razorpay Payment Link emailed/SMS to customer. */
  async createPaymentLink(params: {
    amountPaise: number;
    description: string;
    customer: { name?: string; email?: string; contact?: string };
    notes?: Record<string, string>;
    notifyEmail?: boolean;
    notifySms?: boolean;
  }): Promise<{ id: string; shortUrl: string }> {
    await this.runtime.assertEnabled('payments');
    if (!this.client) {
      throw new Error('Razorpay is not configured');
    }
    const link = await this.client.paymentLink.create({
      amount: params.amountPaise,
      currency: 'INR',
      accept_partial: false,
      description: params.description.slice(0, 2048),
      customer: {
        ...(params.customer.name ? { name: params.customer.name } : {}),
        ...(params.customer.email ? { email: params.customer.email } : {}),
        ...(params.customer.contact
          ? { contact: params.customer.contact }
          : {}),
      },
      notify: {
        email: params.notifyEmail !== false,
        sms: params.notifySms !== false,
      },
      reminder_enable: true,
      notes: params.notes,
    });
    const linkRecord = link as unknown as Record<string, unknown>;
    const shortUrl =
      (typeof linkRecord.short_url === 'string' && linkRecord.short_url) ||
      (typeof linkRecord.shortUrl === 'string' && linkRecord.shortUrl) ||
      '';
    if (!shortUrl) {
      throw new Error('Razorpay payment link missing short_url');
    }
    return { id: link.id as string, shortUrl };
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string): boolean {
    if (
      this.runtime.current().envClass === 'prod' &&
      this.runtime.current().payments.mode !== 'live'
    ) {
      return false;
    }
    const secret = this.config.get<string>('RAZORPAY_WEBHOOK_SECRET');
    if (!secret) {
      this.logger.warn('RAZORPAY_WEBHOOK_SECRET missing');
      return false;
    }
    const body =
      typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
    const expected = crypto
      .createHmac('sha256', secret)
      .update(body)
      .digest('hex');
    try {
      return crypto.timingSafeEqual(
        Buffer.from(expected),
        Buffer.from(signature),
      );
    } catch {
      return false;
    }
  }

  verifyPaymentSignature(params: {
    orderId: string;
    paymentId: string;
    signature: string;
  }): boolean {
    if (
      this.runtime.current().envClass === 'prod' &&
      this.runtime.current().payments.mode !== 'live'
    ) {
      return false;
    }
    const secret = this.config.get<string>('RAZORPAY_KEY_SECRET');
    if (!secret) return false;
    const payload = `${params.orderId}|${params.paymentId}`;
    const expected = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');
    try {
      return crypto.timingSafeEqual(
        Buffer.from(expected),
        Buffer.from(params.signature),
      );
    } catch {
      return false;
    }
  }

  /**
   * Look up a captured payment on Razorpay for an order id (webhook/confirm backup).
   * Localhost never receives Razorpay webhooks — this is the reliable settle path.
   */
  async findCapturedPaymentId(razorpayOrderId: string): Promise<string | null> {
    if (!this.client || this.paymentsDisabled()) return null;
    await this.runtime.assertEnabled('payments');
    try {
      const list = await this.client.orders.fetchPayments(razorpayOrderId);
      const items = (list?.items ?? []) as Array<{
        id?: string;
        status?: string;
        captured?: boolean;
      }>;
      const captured = items.find(
        (p) =>
          p.status === 'captured' ||
          p.captured === true ||
          p.status === 'authorized',
      );
      return captured?.id ?? null;
    } catch (e) {
      this.logger.warn(
        `Razorpay fetchPayments(${razorpayOrderId}) failed: ${(e as Error).message}`,
      );
      return null;
    }
  }

  /** Refund a captured payment. Uses mock id when payments disabled. */
  async createRefund(params: {
    paymentId: string;
    amountPaise: number;
    notes?: Record<string, string>;
  }): Promise<{ id: string; status: string }> {
    if (!Number.isInteger(params.amountPaise) || params.amountPaise <= 0) {
      throw new Error('Refund amount must be greater than zero');
    }
    if (this.paymentsDisabled() || params.paymentId.startsWith('mock_')) {
      const id = `mock_refund_${Date.now()}`;
      this.logger.log(
        `[refund:mock] payment=${params.paymentId} amount=${params.amountPaise} id=${id}`,
      );
      return { id, status: 'processed' };
    }
    if (!this.client) {
      throw new Error('Razorpay is not configured');
    }
    await this.runtime.assertEnabled('payments');
    try {
      const refund = await this.client.payments.refund(params.paymentId, {
        amount: params.amountPaise,
        notes: params.notes,
      });
      return {
        id: refund.id as string,
        status: (refund.status as string) ?? 'processed',
      };
    } catch (e: unknown) {
      const detail = this.formatRazorpayError(e);
      this.logger.warn(
        `Razorpay refund failed payment=${params.paymentId} amount=${params.amountPaise}: ${detail}`,
      );
      throw new Error(detail);
    }
  }

  private formatRazorpayError(e: unknown): string {
    if (e && typeof e === 'object') {
      const err = e as {
        error?: { description?: string; reason?: string; code?: string };
        description?: string;
        message?: string;
      };
      const nested = err.error;
      const parts = [
        nested?.description,
        nested?.reason,
        nested?.code,
        err.description,
        err.message,
      ].filter((p) => typeof p === 'string' && p.trim());
      if (parts.length) return parts.join(' · ');
    }
    if (e instanceof Error && e.message) return e.message;
    return 'Razorpay refund request failed';
  }

  /**
   * Fetch Razorpay settlements (often empty in test mode).
   * https://razorpay.com/docs/api/settlements/fetch-all/
   */
  async fetchSettlements(params?: {
    fromUnix?: number;
    toUnix?: number;
    count?: number;
    skip?: number;
  }): Promise<
    Array<{
      id: string;
      amount: number;
      fees: number;
      tax: number;
      utr: string | null;
      status: string;
      created_at: number;
    }>
  > {
    if (!this.client || this.paymentsDisabled()) return [];
    await this.runtime.assertEnabled('payments');
    try {
      const list = await this.client.settlements.all({
        count: params?.count ?? 40,
        skip: params?.skip ?? 0,
        ...(params?.fromUnix != null ? { from: params.fromUnix } : {}),
        ...(params?.toUnix != null ? { to: params.toUnix } : {}),
      });
      const items = (list?.items ?? []) as Array<{
        id?: string;
        amount?: number;
        fees?: number | null;
        tax?: number | null;
        utr?: string | null;
        status?: string;
        created_at?: number;
      }>;
      return items
        .filter((s) => !!s.id)
        .map((s) => ({
          id: String(s.id),
          amount: Number(s.amount ?? 0),
          fees: Number(s.fees ?? 0),
          tax: Number(s.tax ?? 0),
          utr: s.utr ?? null,
          status: String(s.status ?? 'processed'),
          created_at: Number(s.created_at ?? 0),
        }));
    } catch (e) {
      this.logger.warn(
        `Razorpay settlements.all failed: ${(e as Error).message}`,
      );
      return [];
    }
  }
}
