-- Warehouse Delhivery fields + unique facility name
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "contactPersonName" TEXT;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "registeredName" TEXT;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "returnSameAsPickup" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "returnLine1" TEXT;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "returnPincode" TEXT;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "returnCity" TEXT;
ALTER TABLE "Warehouse" ADD COLUMN IF NOT EXISTS "returnState" TEXT;

-- Order shipping breakup
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "shippingListPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "shippingDiscountPaise" INTEGER NOT NULL DEFAULT 0;

-- Fulfillment pick/pack sessions
CREATE TABLE IF NOT EXISTS "FulfillmentSession" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "phase" TEXT NOT NULL DEFAULT 'PICKING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FulfillmentSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "FulfillmentSession_orderId_key" ON "FulfillmentSession"("orderId");

CREATE TABLE IF NOT EXISTS "FulfillmentLineProgress" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "pickedQty" INTEGER NOT NULL DEFAULT 0,
    "packedQty" INTEGER NOT NULL DEFAULT 0,
    "pickedAt" TIMESTAMP(3),
    "packedAt" TIMESTAMP(3),
    CONSTRAINT "FulfillmentLineProgress_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "FulfillmentLineProgress_sessionId_orderItemId_key"
  ON "FulfillmentLineProgress"("sessionId", "orderItemId");

ALTER TABLE "FulfillmentSession" DROP CONSTRAINT IF EXISTS "FulfillmentSession_orderId_fkey";
ALTER TABLE "FulfillmentSession" ADD CONSTRAINT "FulfillmentSession_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FulfillmentLineProgress" DROP CONSTRAINT IF EXISTS "FulfillmentLineProgress_sessionId_fkey";
ALTER TABLE "FulfillmentLineProgress" ADD CONSTRAINT "FulfillmentLineProgress_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "FulfillmentSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Sync BLR-01 to Test Warehouse (Delhivery One)
UPDATE "Warehouse"
SET
  "name" = 'Test Warehouse',
  "shiprocketPickupName" = 'Test Warehouse',
  "phone" = '9446920152',
  "email" = 'test@gamil.com',
  "line1" = 'GDRA 02 NANDANAM KOTTAPPURAM PARAVUR PO KOLLAM',
  "line2" = NULL,
  "city" = 'Paravur',
  "state" = 'Kerala',
  "pincode" = '691301',
  "country" = 'India',
  "returnSameAsPickup" = true,
  "returnLine1" = NULL,
  "returnPincode" = NULL,
  "returnCity" = NULL,
  "returnState" = NULL,
  "isPrimary" = true,
  "isActive" = true,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'BLR-01';

-- Deactivate DEL-01 until mapped to a Delhivery facility
UPDATE "Warehouse"
SET
  "isActive" = false,
  "isPrimary" = false,
  "shiprocketPickupName" = NULL,
  "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'DEL-01';

-- Unique Delhivery facility names (partial unique via NULL allowed in PG unique)
CREATE UNIQUE INDEX IF NOT EXISTS "Warehouse_shiprocketPickupName_key"
  ON "Warehouse"("shiprocketPickupName");
