-- Events (offers, expos, seminars) and Featured places on the website (P1 Plan and business; Phase 10.13). Only new tables; runs the same on
-- Supabase and plain PostgreSQL. Super Admin writes them; everybody else reads only what stands on the website. Neither belongs to a member.
CREATE TABLE "site_events" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "title_en" TEXT NOT NULL,
    "title_hi" TEXT NOT NULL,
    "title_gu" TEXT NOT NULL,
    "about_en" TEXT NOT NULL,
    "about_hi" TEXT NOT NULL,
    "about_gu" TEXT NOT NULL,
    "by_name" TEXT,
    "city_id" UUID,
    "place" TEXT,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "link" TEXT,
    "photo_id" UUID,
    "shown" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "site_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "site_events_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "list_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "site_events_kind_check" CHECK ("kind" IN ('OFFER', 'EXPO', 'SEMINAR')),
    CONSTRAINT "site_events_time_check" CHECK ("ends_at" > "starts_at"),
    -- A page of our own website, or a secure address. The API checks it more exactly.
    CONSTRAINT "site_events_link_check" CHECK ("link" IS NULL OR "link" ~ '^(/([^/\\]|$)|https://)')
);
CREATE INDEX "site_events_starts_at_id_idx" ON "site_events"("starts_at", "id");
CREATE INDEX "site_events_city_id_idx" ON "site_events"("city_id");

GRANT SELECT, INSERT, UPDATE ON site_events TO aangan_app;
ALTER TABLE site_events ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY site_events_read ON site_events FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (shown AND deleted_at IS NULL));
CREATE POLICY site_events_insert ON site_events FOR INSERT TO aangan_app WITH CHECK (app_role() = 'SUPER_ADMIN');
CREATE POLICY site_events_update ON site_events FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN') WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');

-- One property or one project that stands under "Featured" until a day. It stays as a record when it is over; who did it stands in the change log.
CREATE TABLE "featured_spots" (
    "id" UUID NOT NULL,
    "listing_id" UUID,
    "project_id" UUID,
    "until" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "featured_spots_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "featured_spots_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "featured_spots_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "featured_spots_one_check" CHECK (num_nonnulls("listing_id", "project_id") = 1)
);
CREATE INDEX "featured_spots_listing_id_idx" ON "featured_spots"("listing_id");
CREATE INDEX "featured_spots_project_id_idx" ON "featured_spots"("project_id");
-- Never the same one twice at a time.
CREATE UNIQUE INDEX "featured_spots_one_listing" ON "featured_spots"("listing_id") WHERE "ended_at" IS NULL AND "listing_id" IS NOT NULL;
CREATE UNIQUE INDEX "featured_spots_one_project" ON "featured_spots"("project_id") WHERE "ended_at" IS NULL AND "project_id" IS NOT NULL;

GRANT SELECT, INSERT, UPDATE ON featured_spots TO aangan_app;
ALTER TABLE featured_spots ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY featured_spots_read ON featured_spots FOR SELECT TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (ended_at IS NULL AND until > now()));
CREATE POLICY featured_spots_insert ON featured_spots FOR INSERT TO aangan_app WITH CHECK (app_role() = 'SUPER_ADMIN');
CREATE POLICY featured_spots_update ON featured_spots FOR UPDATE TO aangan_app
  USING (app_role() = 'SUPER_ADMIN') WITH CHECK (app_role() = 'SUPER_ADMIN');

-- The owner hears it (V4-11).
CREATE FUNCTION news_of_featured() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NEW.listing_id IS NOT NULL THEN
    PERFORM app_tell(l.owner_id, 'LISTING.FEATURED', '/app/listings/' || l.id) FROM listings l WHERE l.id = NEW.listing_id;
  ELSE
    PERFORM app_tell(c.owner_id, 'LISTING.PROJECT_FEATURED', '/app/projects/' || p.id) FROM projects p JOIN companies c ON c.id = p.company_id WHERE p.id = NEW.project_id;
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER featured_spots_news AFTER INSERT ON featured_spots FOR EACH ROW WHEN (NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_featured();
REVOKE ALL ON FUNCTION news_of_featured() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON site_events, featured_spots FROM anon, authenticated;
    REVOKE ALL ON FUNCTION news_of_featured() FROM anon, authenticated;
  END IF;
END
$$;
