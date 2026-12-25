-- What a property cost, and since when ("Price history" of the website; Phase 4.4). Only added; runs the same on Supabase and plain PostgreSQL.
CREATE TABLE "listing_prices" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "listing_id" UUID NOT NULL,
  "purpose" TEXT NOT NULL,
  "price" BIGINT NOT NULL,
  "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "listing_prices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "listing_prices_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "listing_prices_listing_id_at_idx" ON "listing_prices"("listing_id", "at" DESC);

-- Who may read a property (the policies of `listings`) may read what it cost. The app writes nothing here: only the trigger does, as the
-- owner of the table (so no FORCE).
GRANT SELECT ON listing_prices TO aangan_app;
ALTER TABLE listing_prices ENABLE ROW LEVEL SECURITY;
CREATE POLICY listing_prices_read ON listing_prices FOR SELECT TO aangan_app USING (EXISTS (SELECT 1 FROM listings l WHERE l.id = listing_id));

-- The price with which it goes Live, and each other one while it is Live.
CREATE FUNCTION listing_price_kept() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF (SELECT (p.price, p.purpose) IS DISTINCT FROM (NEW.price, NEW.purpose) FROM listing_prices p WHERE p.listing_id = NEW.id ORDER BY p.at DESC, p.id DESC LIMIT 1) IS NOT FALSE THEN
    INSERT INTO listing_prices (listing_id, purpose, price) VALUES (NEW.id, NEW.purpose, NEW.price);
  END IF;
  RETURN NULL;
END
$$;
REVOKE EXECUTE ON FUNCTION listing_price_kept() FROM PUBLIC;
CREATE TRIGGER listings_price_kept AFTER INSERT OR UPDATE OF price, status, purpose ON listings
  FOR EACH ROW WHEN (NEW.status = 'LIVE' AND NEW.price IS NOT NULL) EXECUTE FUNCTION listing_price_kept();

-- Those that are Live now start with the price they have.
INSERT INTO listing_prices (listing_id, purpose, price, at) SELECT id, purpose, price, COALESCE(approved_at, now()) FROM listings WHERE status IN ('LIVE', 'SOLD') AND price IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON listing_prices FROM anon, authenticated;
    REVOKE ALL ON FUNCTION listing_price_kept() FROM anon, authenticated;
  END IF;
END
$$;
