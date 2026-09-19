-- Expand: composite index for published PLP default sort
CREATE INDEX IF NOT EXISTS "Product_status_featuredRank_createdAt_idx" ON "Product"("status", "featuredRank", "createdAt");
