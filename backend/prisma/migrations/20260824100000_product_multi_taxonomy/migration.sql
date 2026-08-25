-- AlterEnum
ALTER TYPE "SaleScope" ADD VALUE IF NOT EXISTS 'OCCASION';

-- AlterTable
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "categories" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "collections" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "occasions" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "colors" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Backfill arrays from scalar mirrors
UPDATE "Product"
SET
  "categories" = CASE
    WHEN "category" IS NOT NULL AND btrim("category") <> '' THEN ARRAY["category"]
    ELSE ARRAY[]::TEXT[]
  END
WHERE coalesce(array_length("categories", 1), 0) = 0;

UPDATE "Product"
SET
  "collections" = CASE
    WHEN "collection" IS NOT NULL AND btrim("collection") <> '' THEN ARRAY["collection"]
    ELSE ARRAY[]::TEXT[]
  END
WHERE coalesce(array_length("collections", 1), 0) = 0;

UPDATE "Product"
SET
  "occasions" = CASE
    WHEN "occasion" IS NOT NULL AND btrim("occasion") <> '' THEN ARRAY["occasion"]
    ELSE ARRAY[]::TEXT[]
  END
WHERE coalesce(array_length("occasions", 1), 0) = 0;

UPDATE "Product"
SET
  "colors" = CASE
    WHEN "color" IS NOT NULL AND btrim("color") <> '' THEN ARRAY["color"]
    ELSE ARRAY[]::TEXT[]
  END
WHERE coalesce(array_length("colors", 1), 0) = 0;
