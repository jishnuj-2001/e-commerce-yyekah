-- AlterTable
ALTER TABLE "Collection" ADD COLUMN "editToken" TEXT;
ALTER TABLE "Collection" ADD COLUMN "editTokenAt" TIMESTAMP(3);
ALTER TABLE "Collection" ADD COLUMN "draftJson" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "Collection_editToken_key" ON "Collection"("editToken");
