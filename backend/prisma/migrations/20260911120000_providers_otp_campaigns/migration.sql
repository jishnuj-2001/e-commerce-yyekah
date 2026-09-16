-- OTP caps on EmailSettings, campaign collection targeting, EmailSendLog lookup index.
ALTER TABLE "EmailSettings" ADD COLUMN IF NOT EXISTS "otpMaxPerHour" INTEGER;
ALTER TABLE "EmailSettings" ADD COLUMN IF NOT EXISTS "otpMaxPerDay" INTEGER;

ALTER TABLE "AnnouncementCampaign" ADD COLUMN IF NOT EXISTS "collectionId" TEXT;

ALTER TYPE "AnnouncementType" ADD VALUE IF NOT EXISTS 'COLLECTION';

CREATE INDEX IF NOT EXISTS "EmailSendLog_toEmail_event_createdAt_idx"
  ON "EmailSendLog"("toEmail", "event", "createdAt");
