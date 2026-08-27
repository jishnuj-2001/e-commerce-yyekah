-- CreateTable
CREATE TABLE "EmailSettings" (
    "id" TEXT NOT NULL,
    "categoryEnabled" JSONB NOT NULL DEFAULT '{}',
    "eventEnabled" JSONB NOT NULL DEFAULT '{}',
    "outboundPaused" BOOLEAN NOT NULL DEFAULT false,
    "fromName" TEXT,
    "fromAddress" TEXT,
    "logoUrl" TEXT,
    "requireTrackingForShipped" BOOLEAN NOT NULL DEFAULT true,
    "supportReplyEmailDefault" BOOLEAN NOT NULL DEFAULT true,
    "dailySoftCap" INTEGER NOT NULL DEFAULT 80,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailSettings_pkey" PRIMARY KEY ("id")
);

-- CreateEnum
CREATE TYPE "EmailSendOutcome" AS ENUM ('SENT', 'FAILED', 'MOCK', 'SKIPPED');

-- CreateTable
CREATE TABLE "EmailSendLog" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "outcome" "EmailSendOutcome" NOT NULL,
    "toEmail" TEXT NOT NULL,
    "subject" TEXT,
    "error" TEXT,
    "providerId" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailSendLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmailSendLog_category_event_createdAt_idx" ON "EmailSendLog"("category", "event", "createdAt");

-- CreateIndex
CREATE INDEX "EmailSendLog_createdAt_idx" ON "EmailSendLog"("createdAt");

-- CreateIndex
CREATE INDEX "EmailSendLog_outcome_createdAt_idx" ON "EmailSendLog"("outcome", "createdAt");
