-- Staged pack fail during pick (commit on complete pick)
ALTER TABLE "FulfillmentPack" ADD COLUMN IF NOT EXISTS "failIntentReason" TEXT;
ALTER TABLE "FulfillmentPack" ADD COLUMN IF NOT EXISTS "failIntentRestock" JSONB;
ALTER TABLE "FulfillmentPack" ADD COLUMN IF NOT EXISTS "failIntentAt" TIMESTAMP(3);
