import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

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

  async create(data: {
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
  }) {
    const code = data.code.trim().toUpperCase();
    if (!code) throw new BadRequestException('code is required');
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
    }>,
  ) {
    await this.get(id);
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
          ...(data.isPrimary !== undefined
            ? { isPrimary: data.isPrimary }
            : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      });
    });
  }
}
