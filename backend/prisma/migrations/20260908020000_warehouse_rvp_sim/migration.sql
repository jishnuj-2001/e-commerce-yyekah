-- Extra warehouses + RVP simulator runs (no reverse Shipment).

ALTER TABLE "DeliverySimulationRun" ALTER COLUMN "shipmentId" DROP NOT NULL;
ALTER TABLE "DeliverySimulationRun" ADD COLUMN "ticketId" TEXT;
ALTER TABLE "DeliverySimulationRun" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'FORWARD';

CREATE INDEX "DeliverySimulationRun_ticketId_idx" ON "DeliverySimulationRun"("ticketId");
CREATE INDEX "DeliverySimulationRun_kind_idx" ON "DeliverySimulationRun"("kind");

ALTER TABLE "DeliverySimulationRun" ADD CONSTRAINT "DeliverySimulationRun_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
