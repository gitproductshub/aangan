-- Phase 3.10: "Near me" and "Undo". Only adds.

-- 1. "Near me": open properties with a place on the map.
CREATE INDEX "listings_near_idx" ON "listings"("lat", "lng") WHERE "status" = 'LIVE' AND "deleted_at" IS NULL AND "lat" IS NOT NULL;

-- 2. "Undo": what was deleted leaves the storage some minutes later (apps/api/src/listings/gone-files.service.ts), so it can come back until then.
ALTER TABLE "listings" ADD COLUMN "undo_until" TIMESTAMPTZ(3);
ALTER TABLE "listing_files" ADD COLUMN "in_storage" BOOLEAN NOT NULL DEFAULT true;
UPDATE "listing_files" SET "in_storage" = false WHERE "deleted_at" IS NOT NULL;
CREATE INDEX "listing_files_gone_idx" ON "listing_files"("deleted_at") WHERE "in_storage" AND "deleted_at" IS NOT NULL;
CREATE INDEX "listings_gone_drafts_idx" ON "listings"("deleted_at") WHERE "status" = 'DRAFT' AND "deleted_at" IS NOT NULL;
