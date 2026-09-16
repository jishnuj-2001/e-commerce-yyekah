-- Line-level short pick (drop qty, refund those units, same pack/AWB).
ALTER TYPE "RefundTicketSource" ADD VALUE IF NOT EXISTS 'SHORT_PICK';

ALTER TABLE "PackLine" ADD COLUMN "failedQty" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PackLine" ADD COLUMN "failReason" TEXT;
