-- Phase 2/3: serial returner, exchange prefs, RTO refund source
ALTER TYPE "RefundTicketSource" ADD VALUE IF NOT EXISTS 'RTO';

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "returnRequestCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "serialReturner" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "MarketCommercePolicy"
  ADD COLUMN IF NOT EXISTS "exchangePreferred" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "restockingFeeMinor" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "serialReturnerWindowDays" INTEGER,
  ADD COLUMN IF NOT EXISTS "serialReturnerFeeBumpMinor" INTEGER NOT NULL DEFAULT 0;
