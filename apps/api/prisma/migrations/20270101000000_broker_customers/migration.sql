-- Customers of a broker (P4 "Lead aur deal"; Phase 5.3): who looks for something, when to call again, what was said, and visits. His own book: names,
-- numbers and words are encrypted, and the database gives them to nobody but him.
CREATE TABLE "broker_customers" (
    "id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "name_encrypted" TEXT NOT NULL,
    "phone_encrypted" TEXT,
    "search_keys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "purpose" TEXT NOT NULL,
    "type_id" UUID,
    "area_text" TEXT,
    "bhk" SMALLINT,
    "max" BIGINT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "call_at" TIMESTAMPTZ(3),
    "call_about_encrypted" TEXT,
    "enquiry_id" UUID,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "broker_customers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "broker_customers_purpose_check" CHECK ("purpose" IN ('SELL', 'RENT')),
    CONSTRAINT "broker_customers_status_check" CHECK ("status" IN ('NEW', 'CONTACTED', 'CLOSED'))
);
CREATE INDEX "broker_customers_broker_id_status_id_idx" ON "broker_customers"("broker_id", "status", "id");
CREATE INDEX "broker_customers_broker_id_call_at_idx" ON "broker_customers"("broker_id", "call_at");
CREATE INDEX "broker_customers_search_keys_idx" ON "broker_customers" USING GIN ("search_keys");
CREATE INDEX "broker_customers_enquiry_id_idx" ON "broker_customers"("enquiry_id");
CREATE INDEX "broker_customers_type_id_idx" ON "broker_customers"("type_id");

CREATE TABLE "broker_customer_notes" (
    "id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "text_encrypted" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "broker_customer_notes_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "broker_customer_notes_customer_id_id_idx" ON "broker_customer_notes"("customer_id", "id");
CREATE INDEX "broker_customer_notes_broker_id_idx" ON "broker_customer_notes"("broker_id");

CREATE TABLE "broker_visits" (
    "id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "listing_id" UUID,
    "place_encrypted" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PLANNED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "broker_visits_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "broker_visits_state_check" CHECK ("state" IN ('PLANNED', 'DONE', 'OFF'))
);
CREATE INDEX "broker_visits_customer_id_id_idx" ON "broker_visits"("customer_id", "id");
CREATE INDEX "broker_visits_broker_id_at_idx" ON "broker_visits"("broker_id", "at");
CREATE INDEX "broker_visits_listing_id_idx" ON "broker_visits"("listing_id");

ALTER TABLE "broker_customers" ADD CONSTRAINT "broker_customers_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_customers" ADD CONSTRAINT "broker_customers_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "broker_customers" ADD CONSTRAINT "broker_customers_enquiry_id_fkey" FOREIGN KEY ("enquiry_id") REFERENCES "enquiries"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "broker_customer_notes" ADD CONSTRAINT "broker_customer_notes_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_customer_notes" ADD CONSTRAINT "broker_customer_notes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "broker_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_visits" ADD CONSTRAINT "broker_visits_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_visits" ADD CONSTRAINT "broker_visits_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "broker_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_visits" ADD CONSTRAINT "broker_visits_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Only this broker: no other member, no staff, no Super Admin (his switch to look comes in Part 10), not the server's own work. So test and real
-- accounts can not meet here either. A note or a visit stands only at a customer of his own.
GRANT SELECT, INSERT, UPDATE, DELETE ON broker_customers, broker_customer_notes, broker_visits TO aangan_app;
ALTER TABLE broker_customers ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE broker_customer_notes ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE broker_visits ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY broker_customers_own ON broker_customers FOR ALL TO aangan_app USING (broker_id = app_user_id()) WITH CHECK (broker_id = app_user_id());
CREATE POLICY broker_customer_notes_own ON broker_customer_notes FOR ALL TO aangan_app USING (broker_id = app_user_id())
  WITH CHECK (broker_id = app_user_id() AND EXISTS (SELECT 1 FROM broker_customers c WHERE c.id = customer_id));
CREATE POLICY broker_visits_own ON broker_visits FOR ALL TO aangan_app USING (broker_id = app_user_id())
  WITH CHECK (broker_id = app_user_id() AND EXISTS (SELECT 1 FROM broker_customers c WHERE c.id = customer_id));

-- Two accounts of one broker are made one (P1 Members): his book goes along. The server itself cannot read it, so the database does it.
CREATE FUNCTION broker_book_follow() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE broker_customers SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_customer_notes SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_visits SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  RETURN NULL;
END
$$;
CREATE TRIGGER broker_book_follow AFTER UPDATE OF merged_into_id ON users FOR EACH ROW WHEN (OLD.merged_into_id IS NULL AND NEW.merged_into_id IS NOT NULL AND NEW.role = 'BROKER') EXECUTE FUNCTION broker_book_follow();
REVOKE EXECUTE ON FUNCTION broker_book_follow() FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON broker_customers, broker_customer_notes, broker_visits FROM anon, authenticated;
    REVOKE ALL ON FUNCTION broker_book_follow() FROM anon, authenticated;
  END IF;
END
$$;
