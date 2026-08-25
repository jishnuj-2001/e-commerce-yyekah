-- AlterTable
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "badges" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Backfill from legacy single badge; drop line-faking ORIGINAL / HANDPICKED into badges only if not line markers
UPDATE "Product"
SET "badges" = ARRAY["badge"]
WHERE "badge" IS NOT NULL
  AND "badge" <> ''
  AND cardinality("badges") = 0
  AND upper("badge") NOT IN ('ORIGINAL', 'ORIGINALS', 'SELECTS', 'SELECT', 'HANDPICKED');

-- Keep HANDPICKED as a promo badge when present
UPDATE "Product"
SET "badges" = ARRAY['HANDPICKED']
WHERE upper(coalesce("badge", '')) = 'HANDPICKED'
  AND cardinality("badges") = 0;
