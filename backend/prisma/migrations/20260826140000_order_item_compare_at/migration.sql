-- Snapshot list/MRP on order lines for price breakup (Total MRP / product discount).
ALTER TABLE "OrderItem" ADD COLUMN IF NOT EXISTS "compareAtPaise" INTEGER;
