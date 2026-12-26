-- Property of a broker (P4 "Property upload"; Phase 5.2): his own, or one of an owner. Who that owner is stands in a table of its own and never in
-- `listings`, so nothing that shows a property to somebody can hold it by mistake (V3-9).
CREATE TABLE "listing_owners" (
    "listing_id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "whose" TEXT,
    "name_encrypted" TEXT,
    "phone_encrypted" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "listing_owners_pkey" PRIMARY KEY ("listing_id"),
    CONSTRAINT "listing_owners_whose_check" CHECK ("whose" IN ('MINE', 'OWNER'))
);
CREATE INDEX "listing_owners_broker_id_idx" ON "listing_owners"("broker_id");
ALTER TABLE "listing_owners" ADD CONSTRAINT "listing_owners_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "listing_owners" ADD CONSTRAINT "listing_owners_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only this broker, and only while the property is his: no other member, no staff, no Super Admin (his switch to look comes in Part 10), not even the
-- server's own work. So test and real accounts can not meet here either.
GRANT SELECT, INSERT, UPDATE ON listing_owners TO aangan_app;
ALTER TABLE listing_owners ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY listing_owners_broker ON listing_owners FOR ALL TO aangan_app
  USING (broker_id = app_user_id() AND EXISTS (SELECT 1 FROM listings l WHERE l.id = listing_id AND l.owner_id = app_user_id()))
  WITH CHECK (broker_id = app_user_id() AND EXISTS (SELECT 1 FROM listings l WHERE l.id = listing_id AND l.owner_id = app_user_id()));

-- Two accounts of one broker are made one: it goes along with the property. Given to a customer by Super Admin: it stays behind, and nobody reads it.
CREATE FUNCTION listing_owners_follow() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE listing_owners SET broker_id = NEW.owner_id WHERE listing_id = NEW.id AND (SELECT u.role = 'BROKER' FROM users u WHERE u.id = NEW.owner_id);
  RETURN NULL;
END
$$;
CREATE TRIGGER listing_owners_follow AFTER UPDATE OF owner_id ON listings FOR EACH ROW WHEN (NEW.owner_id <> OLD.owner_id) EXECUTE FUNCTION listing_owners_follow();
REVOKE EXECUTE ON FUNCTION listing_owners_follow() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON listing_owners FROM anon, authenticated;
    REVOKE ALL ON FUNCTION listing_owners_follow() FROM anon, authenticated;
  END IF;
END
$$;
