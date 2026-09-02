-- CreateEnum
CREATE TYPE "CouponAppliesTo" AS ENUM ('ALL', 'COLLECTION', 'PRODUCTS', 'CUSTOMERS');

-- CreateEnum
CREATE TYPE "StorefrontAnnouncementKind" AS ENUM ('CUSTOM', 'EDITION', 'OFFER');

-- AlterTable
ALTER TABLE "Coupon" ADD COLUMN "appliesTo" "CouponAppliesTo" NOT NULL DEFAULT 'ALL';
ALTER TABLE "Coupon" ADD COLUMN "targetIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Coupon" ADD COLUMN "marketId" TEXT;

-- CreateIndex
CREATE INDEX "Coupon_marketId_idx" ON "Coupon"("marketId");

-- AddForeignKey
ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "MarketDeliverySettings" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "freeShippingMinMinor" INTEGER,
    "flatShippingMinor" INTEGER NOT NULL DEFAULT 9900,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketDeliverySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorefrontAnnouncement" (
    "id" TEXT NOT NULL,
    "kind" "StorefrontAnnouncementKind" NOT NULL DEFAULT 'CUSTOM',
    "text" TEXT NOT NULL,
    "link" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorefrontAnnouncement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MarketDeliverySettings_marketId_key" ON "MarketDeliverySettings"("marketId");

-- CreateIndex
CREATE INDEX "StorefrontAnnouncement_active_priority_idx" ON "StorefrontAnnouncement"("active", "priority");

-- AddForeignKey
ALTER TABLE "MarketDeliverySettings" ADD CONSTRAINT "MarketDeliverySettings_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;
