-- Product draft/live, profile extras, fit notes, Q&A
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "draftJson" JSONB;

ALTER TABLE "ModelProfile" ADD COLUMN IF NOT EXISTS "useGenericAvatar" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ModelProfile" ADD COLUMN IF NOT EXISTS "customFieldsJson" JSONB;

ALTER TABLE "ProductModel" ADD COLUMN IF NOT EXISTS "fitNote" TEXT;

DO $$ BEGIN
  CREATE TYPE "ProductQuestionStatus" AS ENUM ('OPEN', 'ANSWERED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "ProductQuestion" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "userId" TEXT,
  "email" TEXT NOT NULL,
  "displayName" TEXT,
  "body" TEXT NOT NULL,
  "status" "ProductQuestionStatus" NOT NULL DEFAULT 'OPEN',
  "attachmentsJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductQuestion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProductQuestionAnswer" (
  "id" TEXT NOT NULL,
  "questionId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "attachmentsJson" JSONB,
  "staffUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductQuestionAnswer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProductQuestionAnswer_questionId_key" ON "ProductQuestionAnswer"("questionId");
CREATE INDEX IF NOT EXISTS "ProductQuestion_productId_status_createdAt_idx" ON "ProductQuestion"("productId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "ProductQuestion_status_createdAt_idx" ON "ProductQuestion"("status", "createdAt");

DO $$ BEGIN
  ALTER TABLE "ProductQuestion" ADD CONSTRAINT "ProductQuestion_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProductQuestionAnswer" ADD CONSTRAINT "ProductQuestionAnswer_questionId_fkey"
    FOREIGN KEY ("questionId") REFERENCES "ProductQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
