-- BLR-01 was seeded with internal code as pickup name; Delhivery needs the registered client warehouse name.
UPDATE "Warehouse"
SET "shiprocketPickupName" = 'bba663-JISHNUJ-do-B2C'
WHERE "code" = 'BLR-01'
  AND ("shiprocketPickupName" IS NULL OR "shiprocketPickupName" IN ('BLR-01', 'DEL-01', ''));
