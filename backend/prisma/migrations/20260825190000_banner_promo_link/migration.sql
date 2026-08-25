-- AlterTable
CREATE TYPE "BannerLinkKind" AS ENUM ('SALE', 'COUPON');

ALTER TABLE "Banner" ADD COLUMN IF NOT EXISTS "linkKind" "BannerLinkKind";
ALTER TABLE "Banner" ADD COLUMN IF NOT EXISTS "linkId" TEXT;
