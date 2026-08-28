-- MSG91 widget OTP stores provider request id for verify step
ALTER TABLE "OtpChallenge" ADD COLUMN IF NOT EXISTS "provider" TEXT;
ALTER TABLE "OtpChallenge" ADD COLUMN IF NOT EXISTS "providerReqId" TEXT;
