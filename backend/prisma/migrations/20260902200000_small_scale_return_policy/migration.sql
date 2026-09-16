-- Align market commerce defaults with small-scale return policy:
-- 1-day return window; free reasons DEFECT / WRONG_ITEM / SIZE_FIT.
ALTER TABLE "MarketCommercePolicy" ALTER COLUMN "returnWindowDays" SET DEFAULT 1;

UPDATE "MarketCommercePolicy"
SET
  "returnWindowDays" = 1,
  "freeReturnReasonsJson" = '["DEFECT","WRONG_ITEM","SIZE_FIT"]'::jsonb,
  "reversePickupFeeMinor" = 0,
  "exchangePreferred" = false
WHERE true;
