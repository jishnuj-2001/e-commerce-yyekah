-- AlterEnum OrderStatus
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'CANCEL_REQUESTED';

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "MarketReverseMode" AS ENUM ('RVP', 'SELF_SHIP', 'DISABLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CancelRefundMode" AS ENUM ('FINANCE_APPROVAL', 'AUTO_UNDER_LIMIT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "RefundTicketSource" AS ENUM ('CANCEL', 'RETURN', 'PACK_FAIL', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "RvpStatus" AS ENUM ('NONE', 'CREATED', 'IN_TRANSIT', 'DELIVERED_TO_WAREHOUSE', 'CANCELLED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable MarketCommercePolicy
CREATE TABLE IF NOT EXISTS "MarketCommercePolicy" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "cancelUntilStatus" "OrderStatus" NOT NULL DEFAULT 'CONFIRMED',
    "cancelRefundMode" "CancelRefundMode" NOT NULL DEFAULT 'FINANCE_APPROVAL',
    "autoRefundMaxMinor" INTEGER,
    "returnsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "returnWindowDays" INTEGER NOT NULL DEFAULT 15,
    "returnShipBackDays" INTEGER NOT NULL DEFAULT 7,
    "reverseMode" "MarketReverseMode" NOT NULL DEFAULT 'RVP',
    "reversePickupFeeMinor" INTEGER NOT NULL DEFAULT 0,
    "freeReturnReasonsJson" JSONB NOT NULL DEFAULT '[]',
    "refundOriginalShippingOnFullReturn" BOOLEAN NOT NULL DEFAULT true,
    "refundDuties" BOOLEAN NOT NULL DEFAULT false,
    "rvpQcEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketCommercePolicy_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MarketCommercePolicy_marketId_key" ON "MarketCommercePolicy"("marketId");

ALTER TABLE "MarketCommercePolicy" DROP CONSTRAINT IF EXISTS "MarketCommercePolicy_marketId_fkey";
ALTER TABLE "MarketCommercePolicy" ADD CONSTRAINT "MarketCommercePolicy_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SupportTicket extras
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "rvpStatus" "RvpStatus" NOT NULL DEFAULT 'NONE';
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "reverseFeePaise" INTEGER;
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "marketId" TEXT;
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "refundSource" "RefundTicketSource";

CREATE INDEX IF NOT EXISTS "SupportTicket_marketId_idx" ON "SupportTicket"("marketId");
CREATE INDEX IF NOT EXISTS "SupportTicket_category_status_idx" ON "SupportTicket"("category", "status");

ALTER TABLE "SupportTicket" DROP CONSTRAINT IF EXISTS "SupportTicket_marketId_fkey";
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed commerce policy from store settings for existing markets
INSERT INTO "MarketCommercePolicy" (
  "id", "marketId", "cancelUntilStatus", "cancelRefundMode", "returnsEnabled",
  "returnWindowDays", "returnShipBackDays", "reverseMode", "reversePickupFeeMinor",
  "freeReturnReasonsJson", "refundOriginalShippingOnFullReturn", "refundDuties",
  "rvpQcEnabled", "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  m."id",
  'CONFIRMED'::"OrderStatus",
  'FINANCE_APPROVAL'::"CancelRefundMode",
  true,
  COALESCE((SELECT s."returnWindowDays" FROM "StoreSettings" s LIMIT 1), 15),
  COALESCE((SELECT s."returnShipBackDays" FROM "StoreSettings" s LIMIT 1), 7),
  CASE
    WHEN 'IN' = ANY(m."countryCodes") THEN 'RVP'::"MarketReverseMode"
    ELSE 'SELF_SHIP'::"MarketReverseMode"
  END,
  0,
  '["DEFECT","WRONG_ITEM","NOT_AS_DESCRIBED"]'::jsonb,
  true,
  false,
  CASE WHEN 'IN' = ANY(m."countryCodes") THEN true ELSE false END,
  NOW()
FROM "Market" m
WHERE NOT EXISTS (
  SELECT 1 FROM "MarketCommercePolicy" p WHERE p."marketId" = m."id"
);
