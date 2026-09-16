-- CreateEnum
CREATE TYPE "InwardSource" AS ENUM ('PURCHASE', 'RETURN', 'RTO', 'OTHER');

-- CreateEnum
CREATE TYPE "InwardStatus" AS ENUM ('DRAFT', 'RECEIVED', 'QA_PASSED', 'QA_FAILED', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InwardLineQa" AS ENUM ('PASS', 'FAIL');

-- CreateTable
CREATE TABLE "InwardReceipt" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "source" "InwardSource" NOT NULL DEFAULT 'PURCHASE',
    "status" "InwardStatus" NOT NULL DEFAULT 'DRAFT',
    "warehouseId" TEXT NOT NULL,
    "supportTicketId" TEXT,
    "orderId" TEXT,
    "note" TEXT,
    "qaNote" TEXT,
    "qaBy" TEXT,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InwardReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InwardLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "orderItemId" TEXT,
    "qaResult" "InwardLineQa",
    "failReason" TEXT,

    CONSTRAINT "InwardLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InwardReceipt_number_key" ON "InwardReceipt"("number");

-- CreateIndex
CREATE INDEX "InwardReceipt_status_source_createdAt_idx" ON "InwardReceipt"("status", "source", "createdAt");

-- CreateIndex
CREATE INDEX "InwardReceipt_warehouseId_idx" ON "InwardReceipt"("warehouseId");

-- CreateIndex
CREATE INDEX "InwardReceipt_supportTicketId_idx" ON "InwardReceipt"("supportTicketId");

-- CreateIndex
CREATE INDEX "InwardReceipt_orderId_idx" ON "InwardReceipt"("orderId");

-- CreateIndex
CREATE INDEX "InwardLine_receiptId_idx" ON "InwardLine"("receiptId");

-- CreateIndex
CREATE INDEX "InwardLine_variantId_idx" ON "InwardLine"("variantId");

-- AddForeignKey
ALTER TABLE "InwardReceipt" ADD CONSTRAINT "InwardReceipt_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardReceipt" ADD CONSTRAINT "InwardReceipt_supportTicketId_fkey" FOREIGN KEY ("supportTicketId") REFERENCES "SupportTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardReceipt" ADD CONSTRAINT "InwardReceipt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardLine" ADD CONSTRAINT "InwardLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "InwardReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardLine" ADD CONSTRAINT "InwardLine_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InwardLine" ADD CONSTRAINT "InwardLine_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
