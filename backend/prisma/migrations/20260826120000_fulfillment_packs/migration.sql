-- Multi-pack fulfillment: packs, pack lines, PARTIALLY_SHIPPED, line warehouse

ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'PARTIALLY_SHIPPED';

DO $$ BEGIN
  CREATE TYPE "FulfillmentPackStatus" AS ENUM (
    'PLANNED',
    'PICKING',
    'PACKED',
    'LABELLED',
    'SHIPPED',
    'DELIVERED',
    'EXCEPTION',
    'CANCELLED'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fulfillmentPlanJson" JSONB;

ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "fulfillmentWarehouseId" TEXT;

CREATE TABLE IF NOT EXISTS "FulfillmentPack" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "status" "FulfillmentPackStatus" NOT NULL DEFAULT 'PLANNED',
    "estimatedDays" INTEGER,
    "shippingListPaise" INTEGER NOT NULL DEFAULT 0,
    "shippingPaise" INTEGER NOT NULL DEFAULT 0,
    "awbCode" TEXT,
    "exceptionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FulfillmentPack_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PackLine" (
    "id" TEXT NOT NULL,
    "packId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    CONSTRAINT "PackLine_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Shipment" ADD COLUMN IF NOT EXISTS "fulfillmentPackId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "FulfillmentPack_orderId_sequence_key" ON "FulfillmentPack"("orderId", "sequence");
CREATE INDEX IF NOT EXISTS "FulfillmentPack_orderId_status_idx" ON "FulfillmentPack"("orderId", "status");
CREATE INDEX IF NOT EXISTS "FulfillmentPack_warehouseId_status_idx" ON "FulfillmentPack"("warehouseId", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "PackLine_packId_orderItemId_key" ON "PackLine"("packId", "orderItemId");
CREATE INDEX IF NOT EXISTS "PackLine_orderItemId_idx" ON "PackLine"("orderItemId");
CREATE INDEX IF NOT EXISTS "OrderItem_fulfillmentWarehouseId_idx" ON "OrderItem"("fulfillmentWarehouseId");
CREATE UNIQUE INDEX IF NOT EXISTS "Shipment_fulfillmentPackId_key" ON "Shipment"("fulfillmentPackId");

ALTER TABLE "FulfillmentPack" DROP CONSTRAINT IF EXISTS "FulfillmentPack_orderId_fkey";
ALTER TABLE "FulfillmentPack" ADD CONSTRAINT "FulfillmentPack_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "FulfillmentPack" DROP CONSTRAINT IF EXISTS "FulfillmentPack_warehouseId_fkey";
ALTER TABLE "FulfillmentPack" ADD CONSTRAINT "FulfillmentPack_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PackLine" DROP CONSTRAINT IF EXISTS "PackLine_packId_fkey";
ALTER TABLE "PackLine" ADD CONSTRAINT "PackLine_packId_fkey"
  FOREIGN KEY ("packId") REFERENCES "FulfillmentPack"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PackLine" DROP CONSTRAINT IF EXISTS "PackLine_orderItemId_fkey";
ALTER TABLE "PackLine" ADD CONSTRAINT "PackLine_orderItemId_fkey"
  FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "OrderItem" DROP CONSTRAINT IF EXISTS "OrderItem_fulfillmentWarehouseId_fkey";
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_fulfillmentWarehouseId_fkey"
  FOREIGN KEY ("fulfillmentWarehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Shipment" DROP CONSTRAINT IF EXISTS "Shipment_fulfillmentPackId_fkey";
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_fulfillmentPackId_fkey"
  FOREIGN KEY ("fulfillmentPackId") REFERENCES "FulfillmentPack"("id") ON DELETE SET NULL ON UPDATE CASCADE;
