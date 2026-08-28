import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ProviderSeverity } from './provider-severity.util';

/** Estimated SMS counts per route when wallet is INR-based (India defaults). */
export type Msg91SmsEstimates = {
  promotional?: number;
  otp?: number;
  transactional?: number;
};

export type Msg91UsageMetrics = {
  walletInr?: number;
  balances: Msg91SmsEstimates;
  ratesInr: {
    promotional: number;
    otp: number;
    transactional: number;
  };
  balanceSource:
    | 'wallet_inr'
    | 'wallet_inr_manual'
    | 'route_credits'
    | 'wallet_api_unavailable'
    | 'none';
  walletNote?: string;
  transport: 'mock' | 'msg91';
  walletLowThresholdInr: number;
  lastPolledAt?: string;
};

@Injectable()
export class Msg91UsageService {
  private readonly logger = new Logger(Msg91UsageService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  resolveAuthKey(): string | undefined {
    const raw = (this.config.get<string>('MSG91_AUTH_KEY') || '').trim();
    if (!raw || raw === 'replace-me') return undefined;
    return raw;
  }

  walletLowThresholdInr(): number {
    const n = Number(this.config.get<string>('MSG91_WALLET_LOW_INR') || 50);
    return Number.isFinite(n) ? n : 50;
  }

  manualWalletInr(): number | undefined {
    const raw = (this.config.get<string>('MSG91_WALLET_INR') || '').trim();
    if (!raw) return undefined;
    const n = parseFloat(raw);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  }

  smsRatesInr(): Msg91UsageMetrics['ratesInr'] {
    const promo = Number(this.config.get<string>('MSG91_RATE_PROMO_INR') || 0.2);
    const otp = Number(this.config.get<string>('MSG91_RATE_OTP_INR') || 0.25);
    const txn = Number(this.config.get<string>('MSG91_RATE_TXN_INR') || 0.25);
    return {
      promotional: Number.isFinite(promo) ? promo : 0.2,
      otp: Number.isFinite(otp) ? otp : 0.25,
      transactional: Number.isFinite(txn) ? txn : 0.25,
    };
  }

  private async fetchBalanceRaw(
    authKey: string,
    type?: string,
  ): Promise<{ text: string; json?: Record<string, unknown> }> {
    const base = `https://control.msg91.com/api/balance.php?authkey=${encodeURIComponent(authKey)}`;
    const url = type
      ? `${base}&type=${encodeURIComponent(type)}`
      : base;
    const res = await fetch(url);
    const text = (await res.text()).trim();
    try {
      const json = JSON.parse(text) as Record<string, unknown>;
      if (json && typeof json === 'object') return { text, json };
    } catch {
      // plain text response
    }
    return { text };
  }

  private parseWalletInr(json?: Record<string, unknown>, text?: string): number | undefined {
    if (json) {
      for (const key of ['MSG91', 'SMS', 'wallet', 'balance', 'Wallet']) {
        const v = json[key];
        if (typeof v === 'number' && Number.isFinite(v)) return v;
        if (typeof v === 'string') {
          const n = parseFloat(v.replace(/[^\d.]/g, ''));
          if (Number.isFinite(n)) return n;
        }
      }
    }
    if (text) {
      const n = parseFloat(text.replace(/[^\d.]/g, ''));
      if (Number.isFinite(n) && text.includes('.')) return n;
    }
    return undefined;
  }

  private parseRouteCredits(text: string): number | undefined {
    if (/invalid route/i.test(text)) return undefined;
    const n = parseFloat(text.replace(/[^\d.]/g, ''));
    return Number.isFinite(n) ? n : undefined;
  }

  private walletMetrics(
    walletInr: number,
    base: Msg91UsageMetrics,
    balanceSource: 'wallet_inr' | 'wallet_inr_manual',
    walletNote?: string,
  ): { metrics: Msg91UsageMetrics; severity: ProviderSeverity } {
    const metrics: Msg91UsageMetrics = {
      ...base,
      walletInr: Math.round(walletInr * 100) / 100,
      balances: this.estimatesFromWallet(walletInr, base.ratesInr),
      balanceSource,
      walletNote,
      lastPolledAt: new Date().toISOString(),
    };
    return { metrics, severity: this.computeSeverity(metrics) };
  }

  private estimatesFromWallet(
    walletInr: number,
    rates: Msg91UsageMetrics['ratesInr'],
  ): Msg91SmsEstimates {
    return {
      promotional:
        rates.promotional > 0
          ? Math.floor(walletInr / rates.promotional)
          : undefined,
      otp: rates.otp > 0 ? Math.floor(walletInr / rates.otp) : undefined,
      transactional:
        rates.transactional > 0
          ? Math.floor(walletInr / rates.transactional)
          : undefined,
    };
  }

  computeSeverity(metrics: Msg91UsageMetrics): ProviderSeverity {
    const threshold = metrics.walletLowThresholdInr;
    if (metrics.walletInr != null) {
      if (metrics.walletInr <= 0) return 'critical';
      if (metrics.walletInr < threshold * 0.25) return 'high';
      if (metrics.walletInr < threshold) return 'warning';
      return 'info';
    }
    const balances = [
      metrics.balances.transactional,
      metrics.balances.otp,
      metrics.balances.promotional,
    ].filter((b): b is number => typeof b === 'number');
    if (balances.length === 0) return 'info';
    const min = Math.min(...balances);
    if (min <= 0) return 'critical';
    if (min < 50) return 'warning';
    return 'info';
  }

  async poll(): Promise<{
    metrics: Msg91UsageMetrics;
    severity: ProviderSeverity;
  }> {
    const authKey = this.resolveAuthKey();
    const walletLowThresholdInr = this.walletLowThresholdInr();
    const ratesInr = this.smsRatesInr();
    const base: Msg91UsageMetrics = {
      balances: {},
      ratesInr,
      balanceSource: 'none',
      transport: authKey ? 'msg91' : 'mock',
      walletLowThresholdInr,
    };

    if (!authKey) {
      return { metrics: base, severity: 'info' };
    }

    try {
      // Wallet accounts return JSON on the default endpoint, e.g. { "MSG91": "50.00" }.
      // type=4 often returns "0" for legacy route credits on wallet-based accounts.
      let walletInr: number | undefined;
      for (const type of [undefined, '4'] as const) {
        const raw = await this.fetchBalanceRaw(authKey, type);
        const parsed = this.parseWalletInr(raw.json, raw.text);
        if (parsed != null) walletInr = parsed;
        if (raw.json && walletInr != null) break;
      }

      if (walletInr != null) {
        return this.walletMetrics(walletInr, base, 'wallet_inr');
      }

      const manualWallet = this.manualWalletInr();
      if (manualWallet != null) {
        return this.walletMetrics(
          manualWallet,
          base,
          'wallet_inr_manual',
          'Wallet INR from MSG91_WALLET_INR — MSG91 public balance API does not return INR wallet for One API accounts.',
        );
      }

      // Legacy route credit balances (SMS credits, not INR wallet)
      const balances: Msg91SmsEstimates = {};
      balances.transactional = this.parseRouteCredits(
        (await this.fetchBalanceRaw(authKey, '4')).text,
      );
      balances.promotional = this.parseRouteCredits(
        (await this.fetchBalanceRaw(authKey, '1')).text,
      );
      balances.otp =
        this.parseRouteCredits((await this.fetchBalanceRaw(authKey, '106')).text) ??
        this.parseRouteCredits((await this.fetchBalanceRaw(authKey, 'otp')).text);

      const routeValues = [
        balances.transactional,
        balances.promotional,
        balances.otp,
      ].filter((v): v is number => typeof v === 'number');

      if (
        routeValues.length > 0 &&
        routeValues.every((v) => v === 0)
      ) {
        const metrics: Msg91UsageMetrics = {
          ...base,
          balances: {},
          balanceSource: 'wallet_api_unavailable',
          walletNote:
            'Route balance API returned 0 for all routes. Wallet-based MSG91 accounts show INR in the panel but have no public wallet balance API — set MSG91_WALLET_INR in backend env to mirror your panel balance.',
          lastPolledAt: new Date().toISOString(),
        };
        return { metrics, severity: 'warning' };
      }

      const metrics: Msg91UsageMetrics = {
        ...base,
        balances,
        balanceSource: 'route_credits',
        lastPolledAt: new Date().toISOString(),
      };
      return { metrics, severity: this.computeSeverity(metrics) };
    } catch (e) {
      this.logger.warn(`MSG91 balance poll failed: ${(e as Error).message}`);
      return {
        metrics: { ...base, lastPolledAt: new Date().toISOString() },
        severity: 'warning',
      };
    }
  }

  async persistSnapshot(metrics: Msg91UsageMetrics, severity: ProviderSeverity) {
    const env = (this.config.get<string>('NODE_ENV') || 'dev').slice(0, 32);
    await this.prisma.providerUsageSnapshot.create({
      data: {
        provider: 'msg91',
        env,
        metrics: metrics as object,
        severity,
      },
    });
  }
}
