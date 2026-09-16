-- Separate phone hero art (portrait / model-focused) vs desktop wide banner
ALTER TABLE "Collection" ADD COLUMN "mobileHeroImageUrl" TEXT;
