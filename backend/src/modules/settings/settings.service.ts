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
    reviewsEnabled?: boolean;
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
        name: 'Women tops',
        unit: 'cm',
        valuesJson: {
          XS: { Bust: '81', Waist: '66', Hip: '89' },
          S: { Bust: '86', Waist: '71', Hip: '94' },
          M: { Bust: '91', Waist: '76', Hip: '99' },
          L: { Bust: '97', Waist: '81', Hip: '104' },
          XL: { Bust: '102', Waist: '86', Hip: '109' },
          XXL: { Bust: '107', Waist: '91', Hip: '114' },
        },
      },
      {
        name: 'Women bottoms',
        unit: 'cm',
        valuesJson: {
          XS: { Waist: '66', Hip: '89' },
          S: { Waist: '71', Hip: '94' },
          M: { Waist: '76', Hip: '99' },
          L: { Waist: '81', Hip: '104' },
          XL: { Waist: '86', Hip: '109' },
          XXL: { Waist: '91', Hip: '114' },
        },
      },
      {
        name: 'Unisex tops',
        unit: 'cm',
        valuesJson: {
          XS: { Chest: '86', Waist: '74', Shoulder: '40' },
          S: { Chest: '91', Waist: '79', Shoulder: '42' },
          M: { Chest: '97', Waist: '84', Shoulder: '44' },
          L: { Chest: '102', Waist: '89', Shoulder: '46' },
          XL: { Chest: '107', Waist: '94', Shoulder: '48' },
          XXL: { Chest: '112', Waist: '99', Shoulder: '50' },
        },
      },
    ];
    const renames: Record<string, string> = {
      'Women tops (IN)': 'Women tops',
      'Women bottoms (IN)': 'Women bottoms',
      'Men tops (IN)': 'Unisex tops',
      'Men bottoms (IN)': 'Women bottoms',
    };
    for (const [oldName, newName] of Object.entries(renames)) {
      const row = await this.prisma.sizeChartPreset.findFirst({
        where: { name: oldName },
      });
      if (row) {
        const clash = await this.prisma.sizeChartPreset.findFirst({
          where: { name: newName, NOT: { id: row.id } },
        });
        if (!clash) {
          await this.prisma.sizeChartPreset.update({
            where: { id: row.id },
            data: { name: newName, unit: 'cm' },
          });
        }
      }
    }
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
