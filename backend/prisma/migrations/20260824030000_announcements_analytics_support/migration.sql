-- AlterTable
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "announceEmailOptIn" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "hsnCode" TEXT;
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "gstRateBps" INTEGER NOT NULL DEFAULT 500;

-- AlterTable
ALTER TABLE "SupportTicketMessage" ADD COLUMN IF NOT EXISTS "emailedAt" TIMESTAMP(3);

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "AnnouncementType" AS ENUM ('COUPON', 'SALE', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AnnouncementCampaignStatus" AS ENUM ('DRAFT', 'SENDING', 'COMPLETED', 'FAILED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AnnouncementDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "AnnouncementCampaign" (
    "id" TEXT NOT NULL,
    "type" "AnnouncementType" NOT NULL,
    "subject" TEXT NOT NULL,
    "bodyText" TEXT NOT NULL,
    "couponId" TEXT,
    "saleWindowId" TEXT,
    "status" "AnnouncementCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "total" INTEGER NOT NULL DEFAULT 0,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "succeeded" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnnouncementCampaign_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AnnouncementDelivery" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "status" "AnnouncementDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AnnouncementDelivery_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AnnouncementCampaign_status_createdAt_idx" ON "AnnouncementCampaign"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "AnnouncementDelivery_campaignId_status_idx" ON "AnnouncementDelivery"("campaignId", "status");
CREATE INDEX IF NOT EXISTS "AnnouncementDelivery_email_idx" ON "AnnouncementDelivery"("email");

DO $$ BEGIN
  ALTER TABLE "AnnouncementDelivery" ADD CONSTRAINT "AnnouncementDelivery_campaignId_fkey"
    FOREIGN KEY ("campaignId") REFERENCES "AnnouncementCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AnnouncementDelivery" ADD CONSTRAINT "AnnouncementDelivery_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
