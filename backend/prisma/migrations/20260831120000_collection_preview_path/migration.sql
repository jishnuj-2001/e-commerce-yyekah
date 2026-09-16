-- AlterTable
ALTER TABLE "Collection" ADD COLUMN "previewPath" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Collection_previewPath_key" ON "Collection"("previewPath");
