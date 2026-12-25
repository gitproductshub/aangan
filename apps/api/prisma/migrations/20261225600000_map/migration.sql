-- Map (Phase 3.5b, owner 25/12/2026): kept answers of the free search, and a counter for Google. Plain SQL: runs the same on
-- Supabase and plain PostgreSQL. Only two new tables, so the running old version keeps working during the deploy.

CREATE TABLE "map_searches" (
    "id" TEXT NOT NULL,
    "places" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "map_searches_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "map_searches_created_at_idx" ON "map_searches"("created_at");

CREATE TABLE "map_usage" (
    "month" TEXT NOT NULL,
    "opened" INTEGER NOT NULL,
    "searched" INTEGER NOT NULL,

    CONSTRAINT "map_usage_pkey" PRIMARY KEY ("month")
);

GRANT SELECT, INSERT, UPDATE, DELETE ON map_searches TO aangan_app;
GRANT SELECT, INSERT, UPDATE ON map_usage TO aangan_app;
ALTER TABLE map_searches ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE map_usage ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY map_searches_system ON map_searches FOR ALL TO aangan_app USING (app_is_system()) WITH CHECK (app_is_system());
CREATE POLICY map_usage_system ON map_usage FOR ALL TO aangan_app USING (app_is_system()) WITH CHECK (app_is_system());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON map_searches, map_usage FROM anon, authenticated;
  END IF;
END
$$;
