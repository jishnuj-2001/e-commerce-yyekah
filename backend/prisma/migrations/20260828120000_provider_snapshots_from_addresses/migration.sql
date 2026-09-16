-- AlterTable
ALTER TABLE "EmailSettings" ADD COLUMN IF NOT EXISTS "fromAddresses" JSONB;

-- CreateTable
CREATE TABLE IF NOT EXISTS "ProviderUsageSnapshot" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "env" TEXT NOT NULL DEFAULT 'dev',
    "metrics" JSONB NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'info',
    "polledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProviderUsageSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ProviderUsageSnapshot_provider_polledAt_idx" ON "ProviderUsageSnapshot"("provider", "polledAt");
