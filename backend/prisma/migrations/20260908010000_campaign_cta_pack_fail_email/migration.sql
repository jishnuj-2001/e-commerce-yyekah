-- Campaign CTA fields + turn ORDER_PACK_FAILED on for existing email settings.
ALTER TABLE "AnnouncementCampaign" ADD COLUMN IF NOT EXISTS "ctaLabel" TEXT;
ALTER TABLE "AnnouncementCampaign" ADD COLUMN IF NOT EXISTS "ctaHref" TEXT;

UPDATE "EmailSettings"
SET "eventEnabled" = jsonb_set(
  COALESCE("eventEnabled", '{}')::jsonb,
  '{ORDER_PACK_FAILED}',
  'true'::jsonb
);
