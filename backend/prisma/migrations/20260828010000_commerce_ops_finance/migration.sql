-- CreateEnum
CREATE TYPE "ExpenseCategory" AS ENUM ('GATEWAY_FEES', 'COURIER', 'ADS', 'RENT', 'PACKAGING', 'OTHER');

-- AlterTable SupportTicket
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "razorpayRefundId" TEXT;
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "returnShipmentExternalId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "SupportTicket_razorpayRefundId_key" ON "SupportTicket"("razorpayRefundId");

-- AlterTable CashLedgerEntry — unique refund id
CREATE UNIQUE INDEX IF NOT EXISTS "CashLedgerEntry_razorpayRefundId_key" ON "CashLedgerEntry"("razorpayRefundId");

-- CreateTable CreditNote
CREATE TABLE IF NOT EXISTS "CreditNote" (
    "id" TEXT NOT NULL,
    "creditNoteNumber" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "supportTicketId" TEXT,
    "amountPaise" INTEGER NOT NULL,
    "taxablePaise" INTEGER NOT NULL DEFAULT 0,
    "cgstPaise" INTEGER NOT NULL DEFAULT 0,
    "sgstPaise" INTEGER NOT NULL DEFAULT 0,
    "igstPaise" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT,
    "razorpayRefundId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CreditNote_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CreditNote_creditNoteNumber_key" ON "CreditNote"("creditNoteNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "CreditNote_supportTicketId_key" ON "CreditNote"("supportTicketId");
CREATE INDEX IF NOT EXISTS "CreditNote_orderId_createdAt_idx" ON "CreditNote"("orderId", "createdAt");
CREATE INDEX IF NOT EXISTS "CreditNote_createdAt_idx" ON "CreditNote"("createdAt");

-- CreateTable BankAccount
CREATE TABLE IF NOT EXISTS "BankAccount" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "bankName" TEXT,
    "accountLast4" TEXT,
    "ifsc" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BankAccount_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "BankAccount_active_idx" ON "BankAccount"("active");

-- CreateTable GatewaySettlement
CREATE TABLE IF NOT EXISTS "GatewaySettlement" (
    "id" TEXT NOT NULL,
    "razorpaySettlementId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "feesPaise" INTEGER NOT NULL DEFAULT 0,
    "taxPaise" INTEGER NOT NULL DEFAULT 0,
    "refundsPaise" INTEGER NOT NULL DEFAULT 0,
    "settledAt" TIMESTAMP(3),
    "utr" TEXT,
    "bankAccountId" TEXT,
    "matchedAt" TIMESTAMP(3),
    "notes" TEXT,
    "rawJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GatewaySettlement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "GatewaySettlement_razorpaySettlementId_key" ON "GatewaySettlement"("razorpaySettlementId");
CREATE INDEX IF NOT EXISTS "GatewaySettlement_settledAt_idx" ON "GatewaySettlement"("settledAt");
CREATE INDEX IF NOT EXISTS "GatewaySettlement_bankAccountId_idx" ON "GatewaySettlement"("bankAccountId");

-- AlterTable Expense
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "category" "ExpenseCategory" NOT NULL DEFAULT 'OTHER';
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "vendorName" TEXT;
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "vendorGstin" TEXT;
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "billNumber" TEXT;
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "billDate" TIMESTAMP(3);
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "taxablePaise" INTEGER;
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "cgstPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "sgstPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "igstPaise" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "itcEligible" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Expense" ADD COLUMN IF NOT EXISTS "billUrl" TEXT;
CREATE INDEX IF NOT EXISTS "Expense_category_createdAt_idx" ON "Expense"("category", "createdAt");

-- FKs
DO $$ BEGIN
  ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "CreditNote" ADD CONSTRAINT "CreditNote_supportTicketId_fkey" FOREIGN KEY ("supportTicketId") REFERENCES "SupportTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "GatewaySettlement" ADD CONSTRAINT "GatewaySettlement_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
