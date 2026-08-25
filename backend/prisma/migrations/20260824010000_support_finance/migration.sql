-- AlterEnum SupportTicketStatus: add new values
ALTER TYPE "SupportTicketStatus" ADD VALUE IF NOT EXISTS 'AWAITING_SHIPMENT';
ALTER TYPE "SupportTicketStatus" ADD VALUE IF NOT EXISTS 'RECEIVED';
ALTER TYPE "SupportTicketStatus" ADD VALUE IF NOT EXISTS 'REJECTED';

-- CreateEnum
CREATE TYPE "SupportTicketType" AS ENUM ('RETURN', 'REFUND_REQUEST', 'SUPPORT');
CREATE TYPE "ReturnReason" AS ENUM ('SIZE_FIT', 'DEFECT', 'WRONG_ITEM', 'NOT_AS_DESCRIBED', 'CHANGE_OF_MIND');
CREATE TYPE "InspectDisposition" AS ENUM ('RESTOCK', 'DAMAGED', 'REJECTED');
CREATE TYPE "LedgerDirection" AS ENUM ('IN', 'OUT');
CREATE TYPE "ExpenseStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');
CREATE TYPE "TicketMessageAuthor" AS ENUM ('CUSTOMER', 'STAFF', 'SYSTEM');

-- AlterTable Order
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "deliveredAt" TIMESTAMP(3);

-- AlterTable StoreSettings
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "returnWindowDays" INTEGER NOT NULL DEFAULT 14;
ALTER TABLE "StoreSettings" ADD COLUMN IF NOT EXISTS "returnShipBackDays" INTEGER NOT NULL DEFAULT 7;

-- AlterTable SupportTicket
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "type" "SupportTicketType" NOT NULL DEFAULT 'SUPPORT';
ALTER TABLE "SupportTicket" ALTER COLUMN "category" SET DEFAULT 'OTHER';
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "returnReason" "ReturnReason";
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "itemsJson" JSONB;
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3);
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "shipByAt" TIMESTAMP(3);
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "receivedAt" TIMESTAMP(3);
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "inspectedAt" TIMESTAMP(3);
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "disposition" "InspectDisposition";
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "refundAmountPaise" INTEGER;
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "relatedReturnId" TEXT;

-- Backfill ticket types from legacy categories
UPDATE "SupportTicket"
SET "type" = 'RETURN'
WHERE "category" IN ('RETURN_REFUND', 'DAMAGED_ITEM', 'WRONG_ITEM')
  AND "type" = 'SUPPORT';

UPDATE "SupportTicket"
SET "type" = 'REFUND_REQUEST'
WHERE "category" = 'PAYMENT_ISSUE'
  AND "type" = 'SUPPORT';

CREATE INDEX IF NOT EXISTS "SupportTicket_type_status_idx" ON "SupportTicket"("type", "status");

ALTER TABLE "SupportTicket"
  DROP CONSTRAINT IF EXISTS "SupportTicket_relatedReturnId_fkey";
ALTER TABLE "SupportTicket"
  ADD CONSTRAINT "SupportTicket_relatedReturnId_fkey"
  FOREIGN KEY ("relatedReturnId") REFERENCES "SupportTicket"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable SupportTicketMessage
CREATE TABLE IF NOT EXISTS "SupportTicketMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "authorKind" "TicketMessageAuthor" NOT NULL,
    "authorUserId" TEXT,
    "body" TEXT NOT NULL,
    "attachmentsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SupportTicketMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SupportTicketMessage_ticketId_createdAt_idx"
  ON "SupportTicketMessage"("ticketId", "createdAt");

ALTER TABLE "SupportTicketMessage"
  DROP CONSTRAINT IF EXISTS "SupportTicketMessage_ticketId_fkey";
ALTER TABLE "SupportTicketMessage"
  ADD CONSTRAINT "SupportTicketMessage_ticketId_fkey"
  FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SupportTicketMessage"
  DROP CONSTRAINT IF EXISTS "SupportTicketMessage_authorUserId_fkey";
ALTER TABLE "SupportTicketMessage"
  ADD CONSTRAINT "SupportTicketMessage_authorUserId_fkey"
  FOREIGN KEY ("authorUserId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed first message from existing ticket.message
INSERT INTO "SupportTicketMessage" ("id", "ticketId", "authorKind", "authorUserId", "body", "attachmentsJson", "createdAt")
SELECT
  'mig_' || t."id",
  t."id",
  'CUSTOMER'::"TicketMessageAuthor",
  t."userId",
  t."message",
  t."attachmentsJson",
  t."createdAt"
FROM "SupportTicket" t
WHERE NOT EXISTS (
  SELECT 1 FROM "SupportTicketMessage" m WHERE m."ticketId" = t."id"
);

-- CreateTable Expense
CREATE TABLE IF NOT EXISTS "Expense" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "note" TEXT,
    "status" "ExpenseStatus" NOT NULL DEFAULT 'SUBMITTED',
    "submittedById" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Expense_status_createdAt_idx" ON "Expense"("status", "createdAt");

ALTER TABLE "Expense"
  DROP CONSTRAINT IF EXISTS "Expense_submittedById_fkey";
ALTER TABLE "Expense"
  ADD CONSTRAINT "Expense_submittedById_fkey"
  FOREIGN KEY ("submittedById") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Expense"
  DROP CONSTRAINT IF EXISTS "Expense_approvedById_fkey";
ALTER TABLE "Expense"
  ADD CONSTRAINT "Expense_approvedById_fkey"
  FOREIGN KEY ("approvedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable CashLedgerEntry
CREATE TABLE IF NOT EXISTS "CashLedgerEntry" (
    "id" TEXT NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "orderId" TEXT,
    "razorpayPaymentId" TEXT,
    "razorpayRefundId" TEXT,
    "expenseId" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CashLedgerEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CashLedgerEntry_expenseId_key" ON "CashLedgerEntry"("expenseId");
CREATE INDEX IF NOT EXISTS "CashLedgerEntry_createdAt_idx" ON "CashLedgerEntry"("createdAt");
CREATE INDEX IF NOT EXISTS "CashLedgerEntry_direction_createdAt_idx" ON "CashLedgerEntry"("direction", "createdAt");
CREATE INDEX IF NOT EXISTS "CashLedgerEntry_orderId_idx" ON "CashLedgerEntry"("orderId");

ALTER TABLE "CashLedgerEntry"
  DROP CONSTRAINT IF EXISTS "CashLedgerEntry_orderId_fkey";
ALTER TABLE "CashLedgerEntry"
  ADD CONSTRAINT "CashLedgerEntry_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CashLedgerEntry"
  DROP CONSTRAINT IF EXISTS "CashLedgerEntry_expenseId_fkey";
ALTER TABLE "CashLedgerEntry"
  ADD CONSTRAINT "CashLedgerEntry_expenseId_fkey"
  FOREIGN KEY ("expenseId") REFERENCES "Expense"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
