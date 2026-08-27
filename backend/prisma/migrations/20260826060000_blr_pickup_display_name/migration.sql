-- Delhivery pickup_location.name is the ClientWarehouse name, not DELHIVERY_CLIENT.
UPDATE "Warehouse"
SET "shiprocketPickupName" = 'Bengaluru Studio'
WHERE "code" = 'BLR-01'
  AND (
    "shiprocketPickupName" IS NULL
    OR "shiprocketPickupName" IN ('BLR-01', 'DEL-01', '', 'bba663-JISHNUJ-do-B2C')
  );
