import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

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
  constructor(private readonly prisma: PrismaService) {}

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
    const code = data.code.trim().toUpperCase();
    if (!code) throw new BadRequestException('code is required');
    await this.assertUniquePickupName(data.shiprocketPickupName);
    return this.prisma.$transaction(async (tx) => {
      if (data.isPrimary) {
        await tx.warehouse.updateMany({ data: { isPrimary: false } });
      }
      return tx.warehouse.create({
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
          shiprocketPickupName: data.shiprocketPickupName?.trim() || null,
          contactPersonName: data.contactPersonName?.trim() || null,
          registeredName: data.registeredName?.trim() || null,
          returnSameAsPickup: data.returnSameAsPickup ?? true,
          returnLine1: data.returnLine1?.trim() || null,
          returnPincode: data.returnPincode?.trim() || null,
          returnCity: data.returnCity?.trim() || null,
          returnState: data.returnState?.trim() || null,
          isPrimary: data.isPrimary ?? false,
          isActive: data.isActive ?? true,
        },
      });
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
    if (data.shiprocketPickupName !== undefined) {
      await this.assertUniquePickupName(data.shiprocketPickupName, id);
    }
    return this.prisma.$transaction(async (tx) => {
      if (data.isPrimary === true) {
        await tx.warehouse.updateMany({
          where: { id: { not: id } },
          data: { isPrimary: false },
        });
      }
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
          ...(data.shiprocketPickupName !== undefined
            ? {
                shiprocketPickupName:
                  data.shiprocketPickupName?.trim() || null,
              }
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
          ...(data.isPrimary !== undefined
            ? { isPrimary: data.isPrimary }
            : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      });
    });
  }
}
