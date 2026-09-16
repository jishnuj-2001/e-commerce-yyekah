import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  AuthMode,
  EmailMode,
  EnvironmentClass,
  PaymentsMode,
  ProviderRuntimePatch,
  ProviderRuntimeState,
  ShippingMode,
} from './provider-runtime.types';

const CACHE_MS = 5_000;

@Injectable()
export class ProviderRuntimeService implements OnModuleInit {
  private readonly logger = new Logger(ProviderRuntimeService.name);
  private cached: ProviderRuntimeState;
  private cachedAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.cached = this.fallback();
  }

  async onModuleInit() {
    try {
      await this.get(true);
    } catch (error) {
      this.logger.warn(
        `Provider runtime settings unavailable at startup; retaining safe environment defaults: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  environment(): EnvironmentClass {
    const raw = this.config.get<string>('ENV_CLASS')?.trim().toLowerCase();
    if (raw === 'dev' || raw === 'qa' || raw === 'prod') return raw;
    if (raw) {
      throw new Error('ENV_CLASS must be one of dev, qa, or prod');
    }
    const legacy = this.config.get<string>('NODE_ENV')?.toLowerCase();
    return legacy === 'production' ? 'prod' : legacy === 'test' ? 'qa' : 'dev';
  }

  private fallback(): ProviderRuntimeState {
    const envClass = this.environment();
    const legacyShipping = (
      this.config.get<string>('SHIPPING_PROVIDER') || 'simulator'
    ).toLowerCase();
    const legacyEmail = (
      this.config.get<string>('EMAIL_TRANSPORT') || ''
    ).toLowerCase();
    const testKey = this.config
      .get<string>('RAZORPAY_KEY_ID')
      ?.startsWith('rzp_test_');
    const paymentsDisabled =
      this.config.get<string>('PAYMENTS_DISABLED') === 'true';
    const authTest =
      this.config.get<string>('AUTH_DISABLED') === 'true' ||
      this.config.get<string>('STOREFRONT_TEST_AUTH') === 'true';

    if (envClass === 'prod') {
      return this.state(envClass, 'live', 'live', 'live', 'live');
    }
    if (envClass === 'qa') {
      return this.state(
        envClass,
        paymentsDisabled ? 'disabled' : testKey ? 'test' : 'disabled',
        legacyShipping === 'delhivery' ? 'staging' : 'simulator',
        legacyEmail === 'mock' ? 'sandbox' : 'sandbox',
        authTest ? 'test' : 'test',
      );
    }
    return this.state(
      envClass,
      paymentsDisabled ? 'disabled' : testKey ? 'test' : 'disabled',
      legacyShipping === 'delhivery' ? 'staging' : 'simulator',
      legacyEmail === 'mock' ? 'sandbox' : 'paused',
      authTest ? 'test' : 'test',
    );
  }

  private state(
    envClass: EnvironmentClass,
    paymentsMode: PaymentsMode,
    shippingMode: ShippingMode,
    emailMode: EmailMode,
    authMode: AuthMode,
  ): ProviderRuntimeState {
    return {
      envClass,
      payments: { mode: paymentsMode, enabled: paymentsMode !== 'disabled' },
      shipping: { mode: shippingMode, enabled: true },
      email: { mode: emailMode, enabled: emailMode !== 'paused' },
      auth: { mode: authMode, enabled: true },
      breakGlassReason: null,
      updatedBy: null,
      updatedAt: null,
    };
  }

  current(): ProviderRuntimeState {
    return this.cached;
  }

  async get(force = false): Promise<ProviderRuntimeState> {
    if (!force && Date.now() - this.cachedAt < CACHE_MS) return this.cached;
    const defaults = this.fallback();
    const row = await this.prisma.providerRuntimeSettings.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        envClass: defaults.envClass,
        paymentsMode: defaults.payments.mode,
        paymentsEnabled: defaults.payments.enabled,
        shippingMode: defaults.shipping.mode,
        shippingEnabled: defaults.shipping.enabled,
        emailMode: defaults.email.mode,
        emailEnabled: defaults.email.enabled,
        authMode: defaults.auth.mode,
        authEnabled: defaults.auth.enabled,
      },
      update: {},
    });
    const envClass = this.environment();
    if (row.envClass !== envClass) {
      throw new Error(
        `Provider settings belong to ${row.envClass}; immutable ENV_CLASS is ${envClass}`,
      );
    }
    this.cached = {
      envClass,
      payments: {
        mode: row.paymentsMode as PaymentsMode,
        enabled: row.paymentsEnabled,
      },
      shipping: {
        mode: row.shippingMode as ShippingMode,
        enabled: row.shippingEnabled,
      },
      email: { mode: row.emailMode as EmailMode, enabled: row.emailEnabled },
      auth: { mode: row.authMode as AuthMode, enabled: row.authEnabled },
      breakGlassReason: row.breakGlassReason,
      updatedBy: row.updatedBy,
      updatedAt: row.updatedAt.toISOString(),
    };
    this.cachedAt = Date.now();
    return this.cached;
  }

  async update(
    patch: ProviderRuntimePatch,
    actor: { id: string; email?: string },
  ): Promise<ProviderRuntimeState> {
    const before = await this.get(true);
    const next: ProviderRuntimeState = {
      ...before,
      payments: { ...before.payments, ...patch.payments },
      shipping: { ...before.shipping, ...patch.shipping },
      email: { ...before.email, ...patch.email },
      auth: { ...before.auth, ...patch.auth },
      breakGlassReason: patch.reason?.trim() || null,
      updatedBy: actor.email || actor.id,
    };
    this.validate(next, patch.reason);

    await this.prisma.$transaction([
      this.prisma.providerRuntimeSettings.update({
        where: { id: 'default' },
        data: {
          paymentsMode: next.payments.mode,
          paymentsEnabled: next.payments.enabled,
          shippingMode: next.shipping.mode,
          shippingEnabled: next.shipping.enabled,
          emailMode: next.email.mode,
          emailEnabled: next.email.enabled,
          authMode: next.auth.mode,
          authEnabled: next.auth.enabled,
          breakGlassReason: next.breakGlassReason,
          updatedBy: next.updatedBy,
        },
      }),
      this.prisma.auditEvent.create({
        data: {
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'providers.runtime.update',
          entity: 'ProviderRuntimeSettings',
          entityId: 'default',
          meta: { before, after: next, reason: patch.reason ?? null },
        },
      }),
    ]);
    this.cachedAt = 0;
    return this.get(true);
  }

  private validate(next: ProviderRuntimeState, reason?: string) {
    if (!['disabled', 'test', 'live'].includes(next.payments.mode)) {
      throw new BadRequestException('Invalid payments mode');
    }
    if (!['simulator', 'staging', 'live'].includes(next.shipping.mode)) {
      throw new BadRequestException('Invalid shipping mode');
    }
    if (!['paused', 'sandbox', 'live'].includes(next.email.mode)) {
      throw new BadRequestException('Invalid email mode');
    }
    if (!['test', 'live'].includes(next.auth.mode)) {
      throw new BadRequestException('Invalid auth mode');
    }
    const liveRequested =
      next.payments.mode === 'live' ||
      next.shipping.mode === 'live' ||
      next.email.mode === 'live' ||
      next.auth.mode === 'live';
    if (next.envClass !== 'prod' && liveRequested && !reason?.trim()) {
      throw new BadRequestException(
        'A break-glass reason is required for live provider modes outside prod',
      );
    }
    if (
      next.envClass === 'prod' &&
      (next.payments.mode !== 'live' ||
        next.shipping.mode !== 'live' ||
        next.email.mode !== 'live' ||
        next.auth.mode !== 'live')
    ) {
      throw new BadRequestException(
        'Prod provider modes must remain live; use the independent enabled switches for emergency pause',
      );
    }
    this.validateConfiguration(next);
  }

  private validateConfiguration(
    state: ProviderRuntimeState,
    provider?: 'payments' | 'shipping' | 'email' | 'auth',
  ) {
    const key = this.config.get<string>('RAZORPAY_KEY_ID')?.trim() || '';
    if (
      (!provider || provider === 'payments') &&
      state.payments.enabled &&
      state.payments.mode === 'live' &&
      !key.startsWith('rzp_live_')
    ) {
      throw new BadRequestException('Live payments require an rzp_live_ key');
    }
    if (
      (!provider || provider === 'payments') &&
      state.payments.enabled &&
      state.payments.mode === 'test' &&
      !key.startsWith('rzp_test_')
    ) {
      throw new BadRequestException('Test payments require an rzp_test_ key');
    }
    const delhiveryUrl = (
      this.config.get<string>('DELHIVERY_BASE_URL') || ''
    ).toLowerCase();
    if (
      (!provider || provider === 'shipping') &&
      state.shipping.enabled &&
      state.shipping.mode !== 'simulator' &&
      !this.config.get<string>('DELHIVERY_API_TOKEN')?.trim()
    ) {
      throw new BadRequestException('Delhivery mode requires an API token');
    }
    if (
      (!provider || provider === 'shipping') &&
      state.shipping.enabled &&
      state.shipping.mode === 'staging' &&
      !delhiveryUrl.includes('staging')
    ) {
      throw new BadRequestException(
        'Staging shipping requires a staging endpoint',
      );
    }
    if (
      (!provider || provider === 'shipping') &&
      state.shipping.enabled &&
      state.shipping.mode === 'live' &&
      (!delhiveryUrl || delhiveryUrl.includes('staging'))
    ) {
      throw new BadRequestException(
        'Live shipping requires a non-staging endpoint',
      );
    }
    if (
      (!provider || provider === 'email') &&
      state.email.enabled &&
      state.email.mode === 'live' &&
      !this.config.get<string>('BREVO_API_KEY')?.startsWith('xkeysib-')
    ) {
      throw new BadRequestException('Live email requires a Brevo REST API key');
    }
    if (
      (!provider || provider === 'auth') &&
      state.auth.enabled &&
      state.auth.mode === 'live' &&
      (this.config.get<string>('AUTH_DISABLED') === 'true' ||
        this.config.get<string>('STOREFRONT_TEST_AUTH') === 'true')
    ) {
      throw new BadRequestException('Live auth cannot use AUTH_DISABLED');
    }
  }

  async assertEnabled(provider: 'payments' | 'shipping' | 'email' | 'auth') {
    await this.get();
    const value = this.cached[provider];
    if (
      !value.enabled ||
      value.mode === 'disabled' ||
      value.mode === 'paused'
    ) {
      throw new ServiceUnavailableException(`${provider} provider is paused`);
    }
    if (this.cached.envClass === 'prod') {
      try {
        this.validateConfiguration(this.cached, provider);
      } catch (error) {
        this.logger.error(`Blocked unsafe prod ${provider} operation`);
        throw new ServiceUnavailableException(
          error instanceof Error
            ? error.message
            : 'Unsafe provider configuration',
        );
      }
    }
    return value;
  }
}
