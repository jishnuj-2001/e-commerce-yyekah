import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ProviderRuntimeService } from './provider-runtime.service';

function config(values: Record<string, string | undefined>) {
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('ProviderRuntimeService', () => {
  it('uses safe QA defaults with legacy fallbacks', () => {
    const service = new ProviderRuntimeService(
      {} as PrismaService,
      config({
        ENV_CLASS: 'qa',
        RAZORPAY_KEY_ID: 'rzp_test_example',
        SHIPPING_PROVIDER: 'simulator',
      }),
    );

    expect(service.current()).toMatchObject({
      envClass: 'qa',
      payments: { mode: 'test', enabled: true },
      shipping: { mode: 'simulator', enabled: true },
      email: { mode: 'sandbox', enabled: true },
      auth: { mode: 'test', enabled: true },
    });
  });

  it('fails closed for test Razorpay credentials in prod', async () => {
    const service = new ProviderRuntimeService(
      {} as PrismaService,
      config({
        ENV_CLASS: 'prod',
        RAZORPAY_KEY_ID: 'rzp_test_example',
        DELHIVERY_BASE_URL: 'https://track.delhivery.com',
        DELHIVERY_API_TOKEN: 'token',
        BREVO_API_KEY: 'xkeysib-example',
      }),
    );
    jest.spyOn(service, 'get').mockResolvedValue(service.current());

    await expect(service.assertEnabled('payments')).rejects.toThrow(
      'Live payments require an rzp_live_ key',
    );
  });

  it('rejects a persisted environment that differs from ENV_CLASS', async () => {
    const prisma = {
      providerRuntimeSettings: {
        upsert: jest.fn().mockResolvedValue({
          id: 'default',
          envClass: 'dev',
          paymentsMode: 'disabled',
          paymentsEnabled: false,
          shippingMode: 'simulator',
          shippingEnabled: true,
          emailMode: 'paused',
          emailEnabled: false,
          authMode: 'test',
          authEnabled: true,
          breakGlassReason: null,
          updatedBy: null,
          updatedAt: new Date(),
        }),
      },
    } as unknown as PrismaService;
    const service = new ProviderRuntimeService(
      prisma,
      config({ ENV_CLASS: 'qa' }),
    );

    await expect(service.get(true)).rejects.toThrow(
      'Provider settings belong to dev',
    );
  });

  it('requires a break-glass reason for live mode in QA', async () => {
    const prisma = {
      providerRuntimeSettings: {
        upsert: jest.fn().mockResolvedValue({
          id: 'default',
          envClass: 'qa',
          paymentsMode: 'test',
          paymentsEnabled: true,
          shippingMode: 'simulator',
          shippingEnabled: true,
          emailMode: 'sandbox',
          emailEnabled: true,
          authMode: 'test',
          authEnabled: true,
          breakGlassReason: null,
          updatedBy: null,
          updatedAt: new Date(),
        }),
      },
    } as unknown as PrismaService;
    const service = new ProviderRuntimeService(
      prisma,
      config({ ENV_CLASS: 'qa', RAZORPAY_KEY_ID: 'rzp_live_example' }),
    );

    await expect(
      service.update(
        { payments: { mode: 'live' } },
        { id: 'owner', email: 'owner@example.com' },
      ),
    ).rejects.toThrow('break-glass reason');
  });
});
