-- AlterTable
ALTER TABLE "FulfillmentPack" ADD COLUMN IF NOT EXISTS "packageType" TEXT;
ALTER TABLE "FulfillmentPack" ADD COLUMN IF NOT EXISTS "packageTypeCustom" TEXT;
ALTER TABLE "FulfillmentPack" ADD COLUMN IF NOT EXISTS "packageWeightG" INTEGER;
ALTER TABLE "FulfillmentPack" ADD COLUMN IF NOT EXISTS "packageLengthCm" INTEGER;
ALTER TABLE "FulfillmentPack" ADD COLUMN IF NOT EXISTS "packageWidthCm" INTEGER;
ALTER TABLE "FulfillmentPack" ADD COLUMN IF NOT EXISTS "packageHeightCm" INTEGER;
