-- Delhivery scans, post-pickup simulation, warehouse reassignment history

ALTER TABLE "Shipment" ADD COLUMN IF NOT EXISTS "pickupExternalId" TEXT;

CREATE TABLE IF NOT EXISTS "ShipmentScan" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "awbCode" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "statusType" TEXT,
    "location" TEXT,
    "instructions" TEXT,
    "scannedAt" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'webhook',
    "rawJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShipmentScan_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ShipmentScan_shipmentId_scannedAt_idx" ON "ShipmentScan"("shipmentId", "scannedAt");
CREATE INDEX IF NOT EXISTS "ShipmentScan_awbCode_idx" ON "ShipmentScan"("awbCode");

CREATE TYPE "DeliverySimStatus" AS ENUM ('RUNNING', 'COMPLETED', 'CANCELLED');

CREATE TABLE IF NOT EXISTS "DeliverySimulationRun" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "awbCode" TEXT NOT NULL,
    "stepIndex" INTEGER NOT NULL DEFAULT 0,
    "status" "DeliverySimStatus" NOT NULL DEFAULT 'RUNNING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "lastError" TEXT,
    CONSTRAINT "DeliverySimulationRun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DeliverySimulationRun_status_startedAt_idx" ON "DeliverySimulationRun"("status", "startedAt");
CREATE INDEX IF NOT EXISTS "DeliverySimulationRun_shipmentId_idx" ON "DeliverySimulationRun"("shipmentId");

CREATE TABLE IF NOT EXISTS "WarehouseReassignment" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "fromWarehouseId" TEXT,
    "toWarehouseId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WarehouseReassignment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "WarehouseReassignment_orderId_createdAt_idx" ON "WarehouseReassignment"("orderId", "createdAt");

ALTER TABLE "ShipmentScan" DROP CONSTRAINT IF EXISTS "ShipmentScan_shipmentId_fkey";
ALTER TABLE "ShipmentScan" ADD CONSTRAINT "ShipmentScan_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DeliverySimulationRun" DROP CONSTRAINT IF EXISTS "DeliverySimulationRun_shipmentId_fkey";
ALTER TABLE "DeliverySimulationRun" ADD CONSTRAINT "DeliverySimulationRun_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WarehouseReassignment" DROP CONSTRAINT IF EXISTS "WarehouseReassignment_orderId_fkey";
ALTER TABLE "WarehouseReassignment" ADD CONSTRAINT "WarehouseReassignment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WarehouseReassignment" DROP CONSTRAINT IF EXISTS "WarehouseReassignment_fromWarehouseId_fkey";
ALTER TABLE "WarehouseReassignment" ADD CONSTRAINT "WarehouseReassignment_fromWarehouseId_fkey" FOREIGN KEY ("fromWarehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "WarehouseReassignment" DROP CONSTRAINT IF EXISTS "WarehouseReassignment_toWarehouseId_fkey";
ALTER TABLE "WarehouseReassignment" ADD CONSTRAINT "WarehouseReassignment_toWarehouseId_fkey" FOREIGN KEY ("toWarehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
