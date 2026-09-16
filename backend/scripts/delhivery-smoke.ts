/**
 * Delhivery + fulfillment API smoke (no Cognito).
 * Usage: npx ts-node --transpile-only scripts/delhivery-smoke.ts
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { DelhiveryApiService } from '../src/modules/shipping/delhivery-api.service';
import { ShippingService } from '../src/modules/shipping/shipping.service';
import { FulfillmentService } from '../src/modules/orders/fulfillment.service';
import { WarehousesService } from '../src/modules/warehouses/warehouses.service';
import { OrderStatus } from '@prisma/client';

const API = process.env.SMOKE_API_URL || 'http://127.0.0.1:4000/api';

type Result = { name: string; ok: boolean; detail: string };

async function httpJson(path: string): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${API}${path}`);
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* keep text */
  }
  return { status: res.status, body };
}

function pass(name: string, detail: string): Result {
  return { name, ok: true, detail };
}
function fail(name: string, detail: string): Result {
  return { name, ok: false, detail };
}

async function main() {
  const results: Result[] = [];

  // --- Public HTTP ---
  {
    const h = await httpJson('/health');
    results.push(
      h.status === 200
        ? pass('GET /health', JSON.stringify(h.body))
        : fail('GET /health', `status ${h.status}`),
    );
  }
  {
    const r = await httpJson('/shipping/serviceability?pin=12');
    const body = r.body as { reason?: string };
    results.push(
      r.status === 200 && body.reason === 'invalid_pin'
        ? pass('serviceability invalid pin', JSON.stringify(r.body))
        : fail('serviceability invalid pin', JSON.stringify(r.body)),
    );
  }
  {
    const r = await httpJson('/shipping/quote?afterDiscountPaise=50000');
    const body = r.body as { quoted?: boolean; message?: string };
    results.push(
      r.status === 200 && body.quoted === false && body.message === 'no_pin'
        ? pass('quote no pin', JSON.stringify(r.body))
        : fail('quote no pin', JSON.stringify(r.body)),
    );
  }
  {
    const r = await httpJson(
      '/shipping/quote?toPin=560001&afterDiscountPaise=50000',
    );
    const body = r.body as {
      quoted?: boolean;
      fromPin?: string;
      chargedPaise?: number;
      provider?: string;
    };
    results.push(
      r.status === 200 && body.quoted === true && body.fromPin === '691301'
        ? pass(
            'quote with pin',
            `from=${body.fromPin} charged=${body.chargedPaise} provider=${body.provider}`,
          )
        : fail('quote with pin', JSON.stringify(r.body)),
    );
  }
  {
    const r = await httpJson(
      '/shipping/quote?toPin=560001&afterDiscountPaise=200000',
    );
    const body = r.body as {
      freeShipping?: boolean;
      chargedPaise?: number;
      discountPaise?: number;
    };
    results.push(
      r.status === 200 &&
        body.freeShipping === true &&
        body.chargedPaise === 0 &&
        (body.discountPaise ?? 0) > 0
        ? pass('quote free shipping', JSON.stringify(r.body))
        : fail('quote free shipping', JSON.stringify(r.body)),
    );
  }
  {
    const r = await httpJson('/admin/shipping/meta');
    results.push(
      r.status === 401
        ? pass('admin meta requires auth', `status ${r.status}`)
        : fail('admin meta requires auth', `status ${r.status}`),
    );
  }

  // --- Nest services (bypass Cognito) ---
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const prisma = app.get(PrismaService);
    const shipping = app.get(ShippingService);
    const delhiveryApi = app.get(DelhiveryApiService);
    const fulfillment = app.get(FulfillmentService);
    const warehouses = app.get(WarehousesService);

    const meta = shipping.shippingMeta();
    results.push(
      meta.provider === 'delhivery'
        ? pass(
            'shippingMeta',
            `provider=${meta.provider} simPickup=${meta.simPickup} simAfter=${meta.simAfterPickup}`,
          )
        : fail('shippingMeta', JSON.stringify(meta)),
    );

    const pin = await delhiveryApi.primaryWarehousePin();
    results.push(
      pin === '691301'
        ? pass('primaryWarehousePin', pin)
        : fail('primaryWarehousePin', pin),
    );

    const whs = await warehouses.list({ activeOnly: true });
    const blr = whs.find((w) => w.code === 'BLR-01');
    results.push(
      blr?.shiprocketPickupName === 'Test Warehouse' && blr.isPrimary
        ? pass(
            'warehouse BLR-01',
            `${blr.shiprocketPickupName} · ${blr.pincode}`,
          )
        : fail('warehouse BLR-01', JSON.stringify(blr)),
    );

    try {
      await warehouses.create({
        code: 'DUP-TEST',
        name: 'Dup',
        line1: 'x',
        city: 'x',
        state: 'x',
        pincode: '560001',
        shiprocketPickupName: 'Test Warehouse',
      });
      results.push(fail('duplicate pickup name', 'create should have failed'));
      await prisma.warehouse.deleteMany({ where: { code: 'DUP-TEST' } });
    } catch (e) {
      results.push(
        pass('duplicate pickup name rejected', (e as Error).message),
      );
    }

    const estimate = await shipping.quoteShipping({
      toPin: '560001',
      afterDiscountPaise: 50000,
    });
    results.push(
      estimate.quoted
        ? pass(
            'admin estimate path',
            `provider=${estimate.provider} list=${estimate.listPaise}`,
          )
        : fail('admin estimate path', JSON.stringify(estimate)),
    );

    // Fulfillment on a PAID order (read-only-ish: start session if needed)
    const paid = await prisma.order.findFirst({
      where: { status: 'PAID' },
      include: {
        items: true,
        fulfillmentPacks: { orderBy: { sequence: 'asc' }, take: 1 },
        fulfillmentSessions: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!paid) {
      results.push(fail('fulfillment start-pick', 'no PAID order found'));
    } else if (!paid.fulfillmentPacks[0]) {
      results.push(fail('fulfillment start-pick', 'PAID order has no packs'));
    } else if (paid.fulfillmentSessions.length > 0) {
      results.push(
        pass(
          'fulfillment session exists',
          `order=${paid.orderNumber} sessions=${paid.fulfillmentSessions.length} phase=${paid.fulfillmentSessions[0].phase}`,
        ),
      );
    } else {
      const packId = paid.fulfillmentPacks[0].id;
      if (paid.status === OrderStatus.PAID) {
        await prisma.order.update({
          where: { id: paid.id },
          data: { status: OrderStatus.CONFIRMED },
        });
      }
      const session = await fulfillment.startPick(paid.id, packId);
      const sessLines = 'lines' in session ? session.lines : [];
      results.push(
        session.phase === 'PICKING' && sessLines.length >= 1
          ? pass(
              'fulfillment start-pick',
              `order=${paid.orderNumber} pack=${packId} lines=${sessLines.length}`,
            )
          : fail('fulfillment start-pick', JSON.stringify(session)),
      );
      if (paid.items[0]) {
        const after = await fulfillment.pickLine(
          paid.id,
          packId,
          paid.items[0].id,
        );
        const line = after.lines?.find(
          (l: { orderItemId: string }) => l.orderItemId === paid.items[0].id,
        );
        results.push(
          line && line.pickedQty >= 1
            ? pass('fulfillment pick-line', `pickedQty=${line.pickedQty}`)
            : fail('fulfillment pick-line', JSON.stringify(line)),
        );
      }
    }

    // Sims list
    const sims = await prisma.deliverySimulationRun.findMany({
      take: 3,
      orderBy: { startedAt: 'desc' },
    });
    results.push(
      pass('sim runs readable', `count_recent=${sims.length}`),
    );

    // Waybill dry-check: ensure resolveDelhiveryPickupName works
    if (blr) {
      try {
        const name = shipping.resolveDelhiveryPickupName(blr);
        results.push(
          name === 'Test Warehouse'
            ? pass('resolveDelhiveryPickupName', name)
            : fail('resolveDelhiveryPickupName', name),
        );
      } catch (e) {
        results.push(fail('resolveDelhiveryPickupName', (e as Error).message));
      }
    }
  } finally {
    await app.close();
  }

  console.log('\n=== Delhivery smoke results ===\n');
  let failed = 0;
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}`);
    console.log(`      ${r.detail}`);
    if (!r.ok) failed += 1;
  }
  console.log(
    `\n${results.length - failed}/${results.length} passed, ${failed} failed`,
  );
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
