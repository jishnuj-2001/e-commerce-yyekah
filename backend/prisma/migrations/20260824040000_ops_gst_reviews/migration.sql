-- AlterEnum ReturnReason
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'ReturnReason' AND e.enumlabel = 'WANT_EXCHANGE'
  ) THEN
    ALTER TYPE "ReturnReason" ADD VALUE 'WANT_EXCHANGE';
  END IF;
END $$;

-- AlterTable ProductReview
ALTER TABLE "ProductReview" ADD COLUMN IF NOT EXISTS "hidden" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable SupportTicket
ALTER TABLE "SupportTicket" ADD COLUMN IF NOT EXISTS "returnLabelAwb" TEXT;
