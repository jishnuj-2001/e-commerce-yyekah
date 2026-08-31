import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../alerts/alerts.service';

@Injectable()
export class SettingsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async onModuleInit() {
    const maxAttempts = 5;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await this.prisma.storeSettings.upsert({
          where: { id: 'default' },
          create: {
            id: 'default',
            announcement: 'Free shipping on orders above ₹1,000',
            supportEmail: 'hello@yyekah.com',
            returnWindowDays: 7,
            returnShipBackDays: 7,
            legalEntityName: 'YYEKAH (Test)',
            registeredAddress:
              'Plot 12, 100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038',
            gstin: '29AAAAA0000A1Z5',
            pan: 'AAAAA0000A',
            grievanceOfficerName: 'Customer Care',
            grievanceOfficerDesignation: 'Grievance Officer',
            grievanceOfficerEmail: 'grievance@yyekah.com',
          },
          update: {},
        });

        // One-time demo backfill when legal fields were never set
        const current = await this.prisma.storeSettings.findUnique({
          where: { id: 'default' },
        });
        if (current && !current.gstin) {
          await this.prisma.storeSettings.update({
            where: { id: 'default' },
            data: {
              legalEntityName: current.legalEntityName || 'YYEKAH (Test)',
              registeredAddress:
                current.registeredAddress ||
                'Plot 12, 100 Feet Road, Indiranagar, Bengaluru, Karnataka 560038',
              gstin: '29AAAAA0000A1Z5',
              pan: current.pan || 'AAAAA0000A',
            },
          });
        }
        await this.ensureSizeChartPresets();
        return;
      } catch (err) {
        const code = (err as { code?: string })?.code;
        const retryable =
          code === 'P1017' ||
          code === 'P1001' ||
          code === 'P1002' ||
          /closed the connection|Can't reach|timed out/i.test(String(err));
        if (!retryable || attempt === maxAttempts) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
  }

  get() {
    return this.prisma.storeSettings.findUniqueOrThrow({
      where: { id: 'default' },
    });
  }

  async update(data: {
    supportEmail?: string | null;
    supportPhone?: string | null;
    gstin?: string | null;
    freeShippingMinPaise?: number;
    flatShippingPaise?: number;
    announcement?: string | null;
    defaultCourier?: string;
    returnWindowDays?: number;
    returnShipBackDays?: number;
    legalEntityName?: string | null;
    registeredAddress?: string | null;
    pan?: string | null;
    grievanceOfficerName?: string | null;
    grievanceOfficerDesignation?: string | null;
    grievanceOfficerEmail?: string | null;
    grievanceOfficerPhone?: string | null;
    paymentMethods?: string | null;
    storeName?: string | null;
    brandAccent?: string | null;
    brandBackground?: string | null;
    aboutBody?: string | null;
    navJson?: unknown;
    maintenanceMode?: boolean;
    checkoutPaused?: boolean;
    awbPaused?: boolean;
    showInterestEnabled?: boolean;
    cookieBannerEnabled?: boolean;
  }) {
    const { paymentMethods, navJson, brandAccent, brandBackground, storeName, aboutBody, ...rest } =
      data;
    const updated = await this.prisma.storeSettings.update({
      where: { id: 'default' },
      data: {
        ...rest,
        ...(storeName !== undefined
          ? { storeName: storeName?.trim() || 'YYEKAH' }
          : {}),
        ...(brandAccent !== undefined
          ? { brandAccent: brandAccent?.trim() || '#BFCBB3' }
          : {}),
        ...(brandBackground !== undefined
          ? { brandBackground: brandBackground?.trim() || '#FAFAF8' }
          : {}),
        ...(aboutBody !== undefined
          ? { aboutBody: aboutBody?.trim() || null }
          : {}),
        ...(navJson !== undefined
          ? { navJson: navJson as import('@prisma/client').Prisma.InputJsonValue }
          : {}),
        ...(paymentMethods !== undefined
          ? {
              paymentMethods:
                paymentMethods?.trim() ||
                'UPI,Cards,Netbanking,Wallets',
            }
          : {}),
      },
    });
    void this.audit
      .record({
        action: 'settings.update',
        entity: 'StoreSettings',
        entityId: 'default',
        meta: data as object as import('@prisma/client').Prisma.InputJsonValue,
      })
      .catch(() => {});
    return updated;
  }

  async ensureSizeChartPresets() {
    const presets = [
      {
        name: 'Women tops (IN)',
        unit: 'in',
        valuesJson: {
          XS: { Bust: '32', Waist: '26', Hip: '35' },
          S: { Bust: '34', Waist: '28', Hip: '37' },
          M: { Bust: '36', Waist: '30', Hip: '39' },
          L: { Bust: '38', Waist: '32', Hip: '41' },
          XL: { Bust: '40', Waist: '34', Hip: '43' },
          XXL: { Bust: '42', Waist: '36', Hip: '45' },
        },
      },
      {
        name: 'Women bottoms (IN)',
        unit: 'in',
        valuesJson: {
          XS: { Waist: '26', Hip: '35' },
          S: { Waist: '28', Hip: '37' },
          M: { Waist: '30', Hip: '39' },
          L: { Waist: '32', Hip: '41' },
          XL: { Waist: '34', Hip: '43' },
          XXL: { Waist: '36', Hip: '45' },
        },
      },
      {
        name: 'Men tops (IN)',
        unit: 'in',
        valuesJson: {
          XS: { Chest: '36', Waist: '31', Shoulder: '16.5' },
          S: { Chest: '38', Waist: '33', Shoulder: '17' },
          M: { Chest: '40', Waist: '35', Shoulder: '17.5' },
          L: { Chest: '42', Waist: '37', Shoulder: '18' },
          XL: { Chest: '44', Waist: '39', Shoulder: '18.5' },
          XXL: { Chest: '46', Waist: '41', Shoulder: '19' },
        },
      },
      {
        name: 'Men bottoms (IN)',
        unit: 'in',
        valuesJson: {
          XS: { Waist: '28', Hip: '35' },
          S: { Waist: '30', Hip: '37' },
          M: { Waist: '32', Hip: '39' },
          L: { Waist: '34', Hip: '41' },
          XL: { Waist: '36', Hip: '43' },
          XXL: { Waist: '38', Hip: '45' },
        },
      },
    ];
    for (const p of presets) {
      const existing = await this.prisma.sizeChartPreset.findFirst({
        where: { name: p.name },
      });
      if (!existing) {
        await this.prisma.sizeChartPreset.create({
          data: {
            name: p.name,
            unit: p.unit,
            valuesJson: p.valuesJson,
          },
        });
      }
    }
  }
}
