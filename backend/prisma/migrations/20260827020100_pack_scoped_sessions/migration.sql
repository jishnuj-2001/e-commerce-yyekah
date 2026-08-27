-- Pack-scoped fulfillment sessions (one session per FulfillmentPack)

ALTER TABLE "FulfillmentSession" DROP CONSTRAINT IF EXISTS "FulfillmentSession_orderId_key";
DROP INDEX IF EXISTS "FulfillmentSession_orderId_key";

ALTER TABLE "FulfillmentSession" ADD COLUMN IF NOT EXISTS "packId" TEXT;

-- Map existing order-level sessions onto packs (one session per pack)
DO $$
DECLARE
  sess RECORD;
  pack_row RECORD;
  first_pack_id TEXT;
  new_session_id TEXT;
  pack_phase TEXT;
  pack_status "FulfillmentPackStatus";
BEGIN
  CREATE TEMP TABLE IF NOT EXISTS _fs_line_snap (
    "sessionId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "pickedQty" INT NOT NULL,
    "packedQty" INT NOT NULL,
    "pickedAt" TIMESTAMP(3),
    "packedAt" TIMESTAMP(3)
  ) ON COMMIT DROP;

  DELETE FROM _fs_line_snap;

  INSERT INTO _fs_line_snap ("sessionId", "orderItemId", "pickedQty", "packedQty", "pickedAt", "packedAt")
  SELECT flp."sessionId", flp."orderItemId", flp."pickedQty", flp."packedQty", flp."pickedAt", flp."packedAt"
  FROM "FulfillmentLineProgress" flp
  INNER JOIN "FulfillmentSession" s ON s.id = flp."sessionId"
  WHERE s."packId" IS NULL;

  FOR sess IN
    SELECT s.* FROM "FulfillmentSession" s WHERE s."packId" IS NULL
  LOOP
    first_pack_id := NULL;

    FOR pack_row IN
      SELECT p.id, p."sequence", p.status
      FROM "FulfillmentPack" p
      WHERE p."orderId" = sess."orderId"
      ORDER BY p."sequence" ASC
    LOOP
      pack_phase := CASE
        WHEN sess.phase = 'DONE' THEN 'DONE'
        WHEN sess.phase = 'PACKING' THEN 'PACKING'
        ELSE 'PICKING'
      END;

      IF first_pack_id IS NULL THEN
        first_pack_id := pack_row.id;
        UPDATE "FulfillmentSession"
        SET "packId" = pack_row.id,
            phase = pack_phase
        WHERE id = sess.id;

        DELETE FROM "FulfillmentLineProgress" flp
        WHERE flp."sessionId" = sess.id
          AND flp."orderItemId" NOT IN (
            SELECT pl."orderItemId" FROM "PackLine" pl WHERE pl."packId" = pack_row.id
          );

        INSERT INTO "FulfillmentLineProgress" (id, "sessionId", "orderItemId", "pickedQty", "packedQty", "pickedAt", "packedAt")
        SELECT
          md5(random()::text || clock_timestamp()::text || pl."orderItemId"),
          sess.id,
          pl."orderItemId",
          COALESCE(snap."pickedQty", 0),
          COALESCE(snap."packedQty", 0),
          snap."pickedAt",
          snap."packedAt"
        FROM "PackLine" pl
        LEFT JOIN _fs_line_snap snap
          ON snap."sessionId" = sess.id AND snap."orderItemId" = pl."orderItemId"
        WHERE pl."packId" = pack_row.id
          AND NOT EXISTS (
            SELECT 1 FROM "FulfillmentLineProgress" x
            WHERE x."sessionId" = sess.id AND x."orderItemId" = pl."orderItemId"
          );
      ELSE
        new_session_id := md5(random()::text || clock_timestamp()::text || pack_row.id);

        INSERT INTO "FulfillmentSession" (id, "orderId", "packId", phase, "startedAt", "updatedAt")
        VALUES (new_session_id, sess."orderId", pack_row.id, pack_phase, sess."startedAt", NOW());

        INSERT INTO "FulfillmentLineProgress" (id, "sessionId", "orderItemId", "pickedQty", "packedQty", "pickedAt", "packedAt")
        SELECT
          md5(random()::text || clock_timestamp()::text || pl."orderItemId"),
          new_session_id,
          pl."orderItemId",
          COALESCE(snap."pickedQty", 0),
          COALESCE(snap."packedQty", 0),
          snap."pickedAt",
          snap."packedAt"
        FROM "PackLine" pl
        LEFT JOIN _fs_line_snap snap
          ON snap."sessionId" = sess.id AND snap."orderItemId" = pl."orderItemId"
        WHERE pl."packId" = pack_row.id;
      END IF;

      -- Align early pack statuses from session phase (do not overwrite terminal states)
      IF pack_row.status IN ('PLANNED', 'PICKING') THEN
        pack_status := CASE
          WHEN sess.phase = 'DONE' THEN 'PACKED'::"FulfillmentPackStatus"
          WHEN sess.phase = 'PACKING' THEN 'PACKING'::"FulfillmentPackStatus"
          WHEN sess.phase = 'PICKING' THEN 'PICKING'::"FulfillmentPackStatus"
          ELSE pack_row.status
        END;
        IF pack_status IS DISTINCT FROM pack_row.status THEN
          UPDATE "FulfillmentPack" SET status = pack_status, "updatedAt" = NOW()
          WHERE id = pack_row.id;
        END IF;
      END IF;
    END LOOP;

    -- Orphan session with no packs: drop it (cannot satisfy packId NOT NULL)
    IF first_pack_id IS NULL THEN
      DELETE FROM "FulfillmentLineProgress" WHERE "sessionId" = sess.id;
      DELETE FROM "FulfillmentSession" WHERE id = sess.id;
    END IF;
  END LOOP;
END $$;

DELETE FROM "FulfillmentLineProgress"
WHERE "sessionId" IN (SELECT id FROM "FulfillmentSession" WHERE "packId" IS NULL);
DELETE FROM "FulfillmentSession" WHERE "packId" IS NULL;

ALTER TABLE "FulfillmentSession" ALTER COLUMN "packId" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "FulfillmentSession_packId_key" ON "FulfillmentSession"("packId");
CREATE INDEX IF NOT EXISTS "FulfillmentSession_orderId_idx" ON "FulfillmentSession"("orderId");

ALTER TABLE "FulfillmentSession" DROP CONSTRAINT IF EXISTS "FulfillmentSession_packId_fkey";
ALTER TABLE "FulfillmentSession" ADD CONSTRAINT "FulfillmentSession_packId_fkey"
  FOREIGN KEY ("packId") REFERENCES "FulfillmentPack"("id") ON DELETE CASCADE ON UPDATE CASCADE;
