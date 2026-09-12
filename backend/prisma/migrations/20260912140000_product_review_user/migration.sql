-- One review per customer per product once userId is set.
-- Existing rows stay without userId (Postgres unique allows multiple NULLs).

ALTER TABLE "ProductReview" ADD COLUMN "userId" TEXT;

CREATE INDEX "ProductReview_userId_idx" ON "ProductReview"("userId");

CREATE UNIQUE INDEX "ProductReview_userId_productId_key" ON "ProductReview"("userId", "productId");

ALTER TABLE "ProductReview" ADD CONSTRAINT "ProductReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
