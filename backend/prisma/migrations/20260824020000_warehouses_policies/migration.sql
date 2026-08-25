-- StoreSettings: return default 7 + legal/grievance fields
ALTER TABLE "StoreSettings" ALTER COLUMN "returnWindowDays" SET DEFAULT 7;
UPDATE "StoreSettings" SET "returnWindowDays" = 7 WHERE "id" = 'default' AND "returnWindowDays" = 14;

ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "legalEntityName" TEXT;
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "registeredAddress" TEXT;
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "pan" TEXT;
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "grievanceOfficerName" TEXT;
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "grievanceOfficerDesignation" TEXT;
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "grievanceOfficerEmail" TEXT;
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "grievanceOfficerPhone" TEXT;

-- Warehouse
CREATE TABLE IF NOT EXISTS "Warehouse" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "phone" TEXT,
    "email" TEXT,
    "line1" TEXT NOT NULL,
    "line2" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'India',
    "shiprocketPickupName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Warehouse_code_key" ON "Warehouse"("code");

-- StockLevel
CREATE TABLE IF NOT EXISTS "StockLevel" (
    "id" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "onHand" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "lowStockAt" INTEGER NOT NULL DEFAULT 2,
    CONSTRAINT "StockLevel_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StockLevel_warehouseId_variantId_key" ON "StockLevel"("warehouseId", "variantId");
CREATE INDEX IF NOT EXISTS "StockLevel_variantId_idx" ON "StockLevel"("variantId");

ALTER TABLE "StockLevel" DROP CONSTRAINT IF EXISTS "StockLevel_warehouseId_fkey";
ALTER TABLE "StockLevel" ADD CONSTRAINT "StockLevel_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockLevel" DROP CONSTRAINT IF EXISTS "StockLevel_variantId_fkey";
ALTER TABLE "StockLevel" ADD CONSTRAINT "StockLevel_variantId_fkey"
  FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- InventoryAdjustment warehouse
ALTER TABLE "InventoryAdjustment" ADD COLUMN IF NOT EXISTS "warehouseId" TEXT;
CREATE INDEX IF NOT EXISTS "InventoryAdjustment_warehouseId_idx" ON "InventoryAdjustment"("warehouseId");
ALTER TABLE "InventoryAdjustment" DROP CONSTRAINT IF EXISTS "InventoryAdjustment_warehouseId_fkey";
ALTER TABLE "InventoryAdjustment" ADD CONSTRAINT "InventoryAdjustment_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Order fulfillment
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "fulfillmentWarehouseId" TEXT;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "estimatedDeliveryDays" INTEGER;
CREATE INDEX IF NOT EXISTS "Order_fulfillmentWarehouseId_status_idx" ON "Order"("fulfillmentWarehouseId", "status");
ALTER TABLE "Order" DROP CONSTRAINT IF EXISTS "Order_fulfillmentWarehouseId_fkey";
ALTER TABLE "Order" ADD CONSTRAINT "Order_fulfillmentWarehouseId_fkey"
  FOREIGN KEY ("fulfillmentWarehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Shipment
CREATE TYPE "ShipmentStatus" AS ENUM ('CREATED', 'AWB_ASSIGNED', 'LABEL_READY', 'PICKUP_SCHEDULED', 'SHIPPED', 'CANCELLED');

CREATE TABLE IF NOT EXISTS "Shipment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'simulator',
    "externalShipmentId" TEXT,
    "awbCode" TEXT,
    "courierName" TEXT,
    "labelHtml" TEXT,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'CREATED',
    "pickupScheduledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Shipment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Shipment_orderId_idx" ON "Shipment"("orderId");
CREATE INDEX IF NOT EXISTS "Shipment_warehouseId_idx" ON "Shipment"("warehouseId");
CREATE INDEX IF NOT EXISTS "Shipment_awbCode_idx" ON "Shipment"("awbCode");

ALTER TABLE "Shipment" DROP CONSTRAINT IF EXISTS "Shipment_orderId_fkey";
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Shipment" DROP CONSTRAINT IF EXISTS "Shipment_warehouseId_fkey";
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_warehouseId_fkey"
  FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seed warehouses
INSERT INTO "Warehouse" ("id", "code", "name", "isActive", "isPrimary", "phone", "email", "line1", "city", "state", "pincode", "country", "shiprocketPickupName", "createdAt", "updatedAt")
VALUES
  ('wh_blr_01', 'BLR-01', 'Bengaluru Studio', true, true, '9800000001', 'blr@yyekah.com', '12 Craft Lane, Indiranagar', 'Bengaluru', 'Karnataka', '560038', 'India', 'BLR-01', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('wh_del_01', 'DEL-01', 'Delhi Hub', true, false, '9800000002', 'del@yyekah.com', '8 Atelier Road, Okhla', 'New Delhi', 'Delhi', '110020', 'India', 'DEL-01', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

-- Migrate all variant stock to BLR-01
INSERT INTO "StockLevel" ("id", "warehouseId", "variantId", "onHand", "reserved", "lowStockAt")
SELECT
  'sl_' || v."id",
  (SELECT "id" FROM "Warehouse" WHERE "code" = 'BLR-01' LIMIT 1),
  v."id",
  v."onHand",
  v."reserved",
  v."lowStockAt"
FROM "ProductVariant" v
WHERE NOT EXISTS (
  SELECT 1 FROM "StockLevel" s
  WHERE s."variantId" = v."id"
    AND s."warehouseId" = (SELECT "id" FROM "Warehouse" WHERE "code" = 'BLR-01' LIMIT 1)
);

-- Ensure DEL-01 has zero rows for each variant
INSERT INTO "StockLevel" ("id", "warehouseId", "variantId", "onHand", "reserved", "lowStockAt")
SELECT
  'sl_del_' || v."id",
  (SELECT "id" FROM "Warehouse" WHERE "code" = 'DEL-01' LIMIT 1),
  v."id",
  0,
  0,
  v."lowStockAt"
FROM "ProductVariant" v
WHERE NOT EXISTS (
  SELECT 1 FROM "StockLevel" s
  WHERE s."variantId" = v."id"
    AND s."warehouseId" = (SELECT "id" FROM "Warehouse" WHERE "code" = 'DEL-01' LIMIT 1)
);
