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
  }) {
    const { paymentMethods, ...rest } = data;
    const updated = await this.prisma.storeSettings.update({
      where: { id: 'default' },
      data: {
        ...rest,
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
}
