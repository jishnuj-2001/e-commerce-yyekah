import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { CatalogOptionType, StaffRole } from '@prisma/client';
import { Public } from '../../common/auth/public.decorator';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { Roles } from '../../common/auth/roles.decorator';
import { RolesGuard } from '../../common/auth/roles.guard';
import { RequirePermission } from '../../common/auth/require-permission.decorator';
import { CatalogService } from '../catalog/catalog.service';
import { ContentService } from '../content/content.service';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { SettingsService } from './settings.service';

@Controller()
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly catalog: CatalogService,
    private readonly content: ContentService,
  ) {}

  @Public()
  @Get('storefront/bootstrap')
  async bootstrap() {
    const [s, categoryOpts, seasonal] = await Promise.all([
      this.settings.get(),
      this.catalog.listOptions(CatalogOptionType.CATEGORY),
      this.catalog.listSeasonalFilterOptions(),
    ]);
    const payload = {
      announcement: s.announcement,
      freeShippingMinPaise: s.freeShippingMinPaise,
      flatShippingPaise: s.flatShippingPaise,
      supportEmail: s.supportEmail,
      supportPhone: s.supportPhone,
      returnWindowDays: s.returnWindowDays,
      returnShipBackDays: s.returnShipBackDays,
      gstin: s.gstin,
      legalEntityName: s.legalEntityName,
      registeredAddress: s.registeredAddress,
      grievanceOfficerName: s.grievanceOfficerName,
      grievanceOfficerDesignation: s.grievanceOfficerDesignation,
      grievanceOfficerEmail: s.grievanceOfficerEmail,
      grievanceOfficerPhone: s.grievanceOfficerPhone,
      pan: s.pan,
      storeName: s.storeName,
      brandAccent: s.brandAccent,
      brandBackground: s.brandBackground,
      aboutBody: s.aboutBody,
      navJson: s.navJson,
      maintenanceMode: s.maintenanceMode,
      checkoutPaused: s.checkoutPaused,
      showInterestEnabled: s.showInterestEnabled,
      reviewsEnabled: s.reviewsEnabled,
      cookieBannerEnabled: s.cookieBannerEnabled,
      paymentMethods: s.paymentMethods
        ? String(s.paymentMethods)
            .split(',')
            .map((m) => m.trim())
            .filter(Boolean)
        : ['UPI', 'Cards', 'Netbanking', 'Wallets'],
      categories: categoryOpts.map((o) => o.label),
      /** Seasonal edition filter values (period codes) */
      collections: seasonal.map((c) => c.value),
      /** Labels for shop filter chips */
      collectionOptions: seasonal,
    };
    return payload;
  }

  @Public()
  @Get('storefront/merch')
  merch() {
    return this.content.getMerch();
  }

  @Get('admin/settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  @RequirePermission('settings.store')
  get() {
    return this.settings.get();
  }

  @Patch('admin/settings')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(StaffRole.OWNER, StaffRole.ADMIN)
  @RequirePermission('settings.store')
  update(@Body() body: UpdateSettingsDto) {
    return this.settings.update(body);
  }
}
