-- Link product questions to User without wiping public answers on account delete.
UPDATE "ProductQuestion" SET "userId" = NULL
WHERE "userId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u.id = "ProductQuestion"."userId");

ALTER TABLE "ProductQuestion" ADD CONSTRAINT "ProductQuestion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "ProductQuestion_userId_status_createdAt_idx" ON "ProductQuestion"("userId", "status", "createdAt");
