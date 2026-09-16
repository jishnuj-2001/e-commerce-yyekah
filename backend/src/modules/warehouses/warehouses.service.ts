import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DelhiveryApiService } from '../shipping/delhivery-api.service';

type DelhiveryFields = {
  contactPersonName?: string | null;
  registeredName?: string | null;
  returnSameAsPickup?: boolean;
  returnLine1?: string | null;
  returnPincode?: string | null;
  returnCity?: string | null;
  returnState?: string | null;
};

@Injectable()
export class WarehousesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly delhivery: DelhiveryApiService,
  ) {}

  list(params?: { activeOnly?: boolean }) {
    return this.prisma.warehouse.findMany({
      where: params?.activeOnly ? { isActive: true } : undefined,
      orderBy: [{ isPrimary: 'desc' }, { code: 'asc' }],
    });
  }

  async get(id: string) {
    const wh = await this.prisma.warehouse.findUnique({ where: { id } });
    if (!wh) throw new NotFoundException('Warehouse not found');
    return wh;
  }

  private async assertUniquePickupName(
    name: string | null | undefined,
    excludeId?: string,
  ) {
    const trimmed = name?.trim();
    if (!trimmed) return;
    const existing = await this.prisma.warehouse.findFirst({
      where: {
        shiprocketPickupName: trimmed,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    if (existing) {
      throw new BadRequestException(
        `Delhivery facility name "${trimmed}" is already mapped to warehouse ${existing.code}`,
      );
    }
  }

  async leftoverAvailableUnits(warehouseId: string): Promise<number> {
    const levels = await this.prisma.stockLevel.findMany({
      where: { warehouseId },
      select: { onHand: true, reserved: true },
    });
    return levels.reduce(
      (n, l) => n + Math.max(0, l.onHand - l.reserved),
      0,
    );
  }

  /**
   * Make this the only active / primary origin. Others stay in the catalog
   * for leftover stock until transferred.
   */
  async activate(id: string) {
    await this.get(id);
    const others = await this.prisma.warehouse.findMany({
      where: { id: { not: id } },
      select: { id: true, code: true },
    });
    const leftoverByWarehouse: { code: string; available: number }[] = [];
    for (const o of others) {
      const available = await this.leftoverAvailableUnits(o.id);
      if (available > 0) {
        leftoverByWarehouse.push({ code: o.code, available });
      }
    }
    const warehouse = await this.prisma.$transaction(async (tx) => {
      await tx.warehouse.updateMany({
        where: { id: { not: id } },
        data: { isActive: false, isPrimary: false },
      });
      return tx.warehouse.update({
        where: { id },
        data: { isActive: true, isPrimary: true },
      });
    });
    return { warehouse, leftoverByWarehouse };
  }

  async create(
    data: {
      code: string;
      name: string;
      phone?: string | null;
      email?: string | null;
      line1: string;
      line2?: string | null;
      city: string;
      state: string;
      pincode: string;
      country?: string;
      shiprocketPickupName?: string | null;
      isPrimary?: boolean;
      isActive?: boolean;
    } & DelhiveryFields,
  ) {
    const existing = await this.prisma.warehouse.count();
    const isFirst = existing === 0;
    const code = data.code.trim().toUpperCase();
    if (!code) throw new BadRequestException('code is required');
    const pickup =
      data.shiprocketPickupName?.trim() || data.name.trim() || null;
    await this.assertUniquePickupName(pickup);
    return this.prisma.warehouse.create({
      data: {
        code,
        name: data.name.trim(),
        phone: data.phone?.trim() || null,
        email: data.email?.trim() || null,
        line1: data.line1.trim(),
        line2: data.line2?.trim() || null,
        city: data.city.trim(),
        state: data.state.trim(),
        pincode: data.pincode.trim(),
        country: data.country?.trim() || 'India',
        shiprocketPickupName: pickup,
        contactPersonName: data.contactPersonName?.trim() || null,
        registeredName: data.registeredName?.trim() || null,
        returnSameAsPickup: data.returnSameAsPickup ?? true,
        returnLine1: data.returnLine1?.trim() || null,
        returnPincode: data.returnPincode?.trim() || null,
        returnCity: data.returnCity?.trim() || null,
        returnState: data.returnState?.trim() || null,
        // Extra locations stay inactive until stock is moved and this is activated.
        isPrimary: isFirst,
        isActive: isFirst,
      },
    });
  }

  async update(
    id: string,
    data: Partial<{
      name: string;
      phone: string | null;
      email: string | null;
      line1: string;
      line2: string | null;
      city: string;
      state: string;
      pincode: string;
      country: string;
      shiprocketPickupName: string | null;
      isPrimary: boolean;
      isActive: boolean;
    }> &
      DelhiveryFields,
  ) {
    await this.get(id);
    if (data.isActive === true || data.isPrimary === true) {
      await this.activate(id);
      data = { ...data, isActive: undefined, isPrimary: undefined };
    }
    if (data.isActive === false || data.isPrimary === false) {
      throw new BadRequestException(
        'Activate another warehouse instead of turning this one off. Only one location can be active.',
      );
    }
    if (data.shiprocketPickupName !== undefined) {
      await this.assertUniquePickupName(
        data.shiprocketPickupName?.trim() || data.name?.trim() || null,
        id,
      );
    }
    const nextPickup =
      data.shiprocketPickupName !== undefined
        ? data.shiprocketPickupName?.trim() || data.name?.trim() || null
        : undefined;
    return this.prisma.$transaction(async (tx) => {
      return tx.warehouse.update({
        where: { id },
        data: {
          ...(data.name !== undefined ? { name: data.name.trim() } : {}),
          ...(data.phone !== undefined
            ? { phone: data.phone?.trim() || null }
            : {}),
          ...(data.email !== undefined
            ? { email: data.email?.trim() || null }
            : {}),
          ...(data.line1 !== undefined ? { line1: data.line1.trim() } : {}),
          ...(data.line2 !== undefined
            ? { line2: data.line2?.trim() || null }
            : {}),
          ...(data.city !== undefined ? { city: data.city.trim() } : {}),
          ...(data.state !== undefined ? { state: data.state.trim() } : {}),
          ...(data.pincode !== undefined
            ? { pincode: data.pincode.trim() }
            : {}),
          ...(data.country !== undefined
            ? { country: data.country.trim() }
            : {}),
          ...(nextPickup !== undefined
            ? { shiprocketPickupName: nextPickup }
            : {}),
          ...(data.contactPersonName !== undefined
            ? {
                contactPersonName:
                  data.contactPersonName?.trim() || null,
              }
            : {}),
          ...(data.registeredName !== undefined
            ? { registeredName: data.registeredName?.trim() || null }
            : {}),
          ...(data.returnSameAsPickup !== undefined
            ? { returnSameAsPickup: data.returnSameAsPickup }
            : {}),
          ...(data.returnLine1 !== undefined
            ? { returnLine1: data.returnLine1?.trim() || null }
            : {}),
          ...(data.returnPincode !== undefined
            ? { returnPincode: data.returnPincode?.trim() || null }
            : {}),
          ...(data.returnCity !== undefined
            ? { returnCity: data.returnCity?.trim() || null }
            : {}),
          ...(data.returnState !== undefined
            ? { returnState: data.returnState?.trim() || null }
            : {}),
        },
      });
    });
  }

  async syncToDelhivery(id: string) {
    const wh = await this.get(id);
    const pickupName = (wh.shiprocketPickupName || wh.name).trim();
    if (!pickupName) {
      throw new BadRequestException(
        'Set a Delhivery pickup name (ClientWarehouse name) before registering.',
      );
    }
    const result = await this.delhivery.registerOrUpdateClientWarehouse({
      name: pickupName,
      phone: wh.phone,
      email: wh.email,
      line1: wh.line1,
      line2: wh.line2,
      city: wh.city,
      state: wh.state,
      pincode: wh.pincode,
      country: wh.country,
      registeredName: wh.registeredName,
      returnSameAsPickup: wh.returnSameAsPickup,
      returnLine1: wh.returnLine1,
      returnPincode: wh.returnPincode,
      returnCity: wh.returnCity,
      returnState: wh.returnState,
    });
    const updated =
      result.pickupName !== wh.shiprocketPickupName
        ? await this.prisma.warehouse.update({
            where: { id },
            data: { shiprocketPickupName: result.pickupName },
          })
        : wh;
    return { warehouse: updated, delhivery: result };
  }
}
