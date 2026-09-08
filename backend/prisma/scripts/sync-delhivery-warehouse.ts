/**
 * Sync YYEKAH warehouse to Delhivery pickup location + consolidate inventory.
 * Usage: npm run warehouse:sync-delhivery
 */
import { PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';

const prisma = new PrismaClient();

type Fixture = {
  targetWarehouseCode: string;
  delhivery: {
    facilityName: string;
    contactPersonName?: string | null;
    phone: string;
    email?: string | null;
    line1: string;
    city: string;
    state: string;
    pincode: string;
    country: string;
    returnSameAsPickup: boolean;
    returnLine1?: string | null;
    returnPincode?: string | null;
    returnCity?: string | null;
    returnState?: string | null;
  };
};

async function main() {
  const fixturePath = path.join(
    __dirname,
    '../fixtures/delhivery-test-warehouse.json',
  );
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as Fixture;
  const d = fixture.delhivery;

  await prisma.$transaction(
    async (tx) => {
    const target = await tx.warehouse.findUnique({
      where: { code: fixture.targetWarehouseCode },
    });
    if (!target) {
      throw new Error(`Warehouse ${fixture.targetWarehouseCode} not found`);
    }

    await tx.warehouse.update({
      where: { id: target.id },
      data: {
        name: d.facilityName,
        shiprocketPickupName: d.facilityName,
        contactPersonName: d.contactPersonName?.trim() || null,
        phone: d.phone.replace(/\D/g, '').slice(-10),
        email: d.email?.trim() || null,
        line1: d.line1.trim(),
        city: d.city.trim(),
        state: d.state.trim(),
        pincode: d.pincode.trim(),
        country: d.country.trim() || 'India',
        returnSameAsPickup: d.returnSameAsPickup,
        returnLine1: d.returnSameAsPickup
          ? null
          : d.returnLine1?.trim() || null,
        returnPincode: d.returnSameAsPickup
          ? null
          : d.returnPincode?.trim() || null,
        returnCity: d.returnSameAsPickup ? null : d.returnCity?.trim() || null,
        returnState: d.returnSameAsPickup
          ? null
          : d.returnState?.trim() || null,
        isPrimary: true,
        isActive: true,
      },
    });

    const others = await tx.warehouse.findMany({
      where: { id: { not: target.id } },
    });

    const allStock = await tx.stockLevel.findMany();
    const byVariant = new Map<
      string,
      { onHand: number; reserved: number; lowStockAt: number }
    >();
    for (const row of allStock) {
      const cur = byVariant.get(row.variantId) ?? {
        onHand: 0,
        reserved: 0,
        lowStockAt: row.lowStockAt,
      };
      cur.onHand += row.onHand;
      cur.reserved += row.reserved;
      byVariant.set(row.variantId, cur);
    }

    if (others.length) {
      await tx.stockLevel.deleteMany({
        where: { warehouseId: { in: others.map((w) => w.id) } },
      });
    }

    for (const [variantId, totals] of byVariant) {
      await tx.stockLevel.upsert({
        where: {
          warehouseId_variantId: {
            warehouseId: target.id,
            variantId,
          },
        },
        create: {
          warehouseId: target.id,
          variantId,
          onHand: totals.onHand,
          reserved: totals.reserved,
          lowStockAt: totals.lowStockAt,
        },
        update: {
          onHand: totals.onHand,
          reserved: totals.reserved,
        },
      });
    }

    const otherIds = others.map((w) => w.id);
    if (otherIds.length) {
      await tx.fulfillmentPack.updateMany({
        where: { warehouseId: { in: otherIds } },
        data: { warehouseId: target.id },
      });
      await tx.shipment.updateMany({
        where: { warehouseId: { in: otherIds } },
        data: { warehouseId: target.id },
      });
      await tx.inwardReceipt.updateMany({
        where: { warehouseId: { in: otherIds } },
        data: { warehouseId: target.id },
      });
      await tx.order.updateMany({
        where: { fulfillmentWarehouseId: { in: otherIds } },
        data: { fulfillmentWarehouseId: target.id },
      });
      await tx.orderItem.updateMany({
        where: { fulfillmentWarehouseId: { in: otherIds } },
        data: { fulfillmentWarehouseId: target.id },
      });
      await tx.warehouseReassignment.updateMany({
        where: { toWarehouseId: { in: otherIds } },
        data: { toWarehouseId: target.id },
      });
      await tx.warehouseReassignment.updateMany({
        where: { fromWarehouseId: { in: otherIds } },
        data: { fromWarehouseId: target.id },
      });
      await tx.inventoryAdjustment.updateMany({
        where: { warehouseId: { in: otherIds } },
        data: { warehouseId: target.id },
      });
      await tx.warehouse.deleteMany({
        where: { id: { in: otherIds } },
      });
    }

    const variants = await tx.productVariant.findMany({
      select: { id: true },
    });
    for (const v of variants) {
      const levels = await tx.stockLevel.findMany({
        where: { variantId: v.id },
      });
      const onHand = levels.reduce((s, l) => s + l.onHand, 0);
      const reserved = levels.reduce((s, l) => s + l.reserved, 0);
      await tx.productVariant.update({
        where: { id: v.id },
        data: { onHand, reserved },
      });
    }
  },
    { timeout: 120_000, maxWait: 20_000 },
  );

  console.log(
    `Synced ${fixture.targetWarehouseCode} → "${d.facilityName}"; extra warehouses remapped and deleted.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => void prisma.$disconnect());
