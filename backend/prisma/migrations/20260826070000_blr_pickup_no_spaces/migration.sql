-- Delhivery stores warehouse names without spaces (Bengaluru Studio → BengaluruStudio).
UPDATE "Warehouse"
SET "shiprocketPickupName" = 'BengaluruStudio'
WHERE "code" = 'BLR-01'
  AND (
    "shiprocketPickupName" IS NULL
    OR "shiprocketPickupName" IN ('BLR-01', 'DEL-01', '', 'bba663-JISHNUJ-do-B2C', 'Bengaluru Studio')
  );
