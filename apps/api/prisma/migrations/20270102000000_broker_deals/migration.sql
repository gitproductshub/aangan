-- Deals of a broker and his commission (P4 "Kharid / vechan / rent ke deals", "Deal pipeline", "Commission tracker"; Phase 5.4). His own record, never a
-- payment of Aangan: names and words are encrypted, and the database gives them to nobody but him.
CREATE TABLE "broker_deals" (
    "id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name_encrypted" TEXT NOT NULL,
    "search_keys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "customer_id" UUID,
    "listing_id" UUID,
    "place_encrypted" TEXT,
    "amount" BIGINT,
    "fee_kind" TEXT,
    "fee" DECIMAL(12,2),
    "fee_total" BIGINT,
    "received" BIGINT NOT NULL DEFAULT 0,
    "stage" TEXT NOT NULL DEFAULT 'TALK',
    "stage_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note_encrypted" TEXT,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "broker_deals_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "broker_deals_kind_check" CHECK ("kind" IN ('BUY', 'SELL', 'RENT')),
    CONSTRAINT "broker_deals_stage_check" CHECK ("stage" IN ('TALK', 'SHOWN', 'PRICE', 'TOKEN', 'PAPERS', 'DONE', 'LOST')),
    CONSTRAINT "broker_deals_fee_check" CHECK (("fee_kind" IS NULL) = ("fee" IS NULL) AND ("fee_kind" IS NULL OR "fee_kind" IN ('PERCENT', 'MONTHS', 'AMOUNT'))),
    -- What is done has a commission in rupees, so nothing is missing in the sums.
    CONSTRAINT "broker_deals_done_check" CHECK ("stage" <> 'DONE' OR "fee_total" IS NOT NULL)
);
CREATE INDEX "broker_deals_broker_id_stage_id_idx" ON "broker_deals"("broker_id", "stage", "id");
CREATE INDEX "broker_deals_search_keys_idx" ON "broker_deals" USING GIN ("search_keys");
CREATE INDEX "broker_deals_customer_id_idx" ON "broker_deals"("customer_id");
CREATE INDEX "broker_deals_listing_id_idx" ON "broker_deals"("listing_id");

CREATE TABLE "broker_deal_payments" (
    "id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "amount" BIGINT NOT NULL,
    "paid_on" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "broker_deal_payments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "broker_deal_payments_amount_check" CHECK ("amount" > 0)
);
CREATE INDEX "broker_deal_payments_deal_id_id_idx" ON "broker_deal_payments"("deal_id", "id");
CREATE INDEX "broker_deal_payments_broker_id_paid_on_idx" ON "broker_deal_payments"("broker_id", "paid_on");

ALTER TABLE "broker_deals" ADD CONSTRAINT "broker_deals_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_deals" ADD CONSTRAINT "broker_deals_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "broker_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "broker_deals" ADD CONSTRAINT "broker_deals_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "broker_deal_payments" ADD CONSTRAINT "broker_deal_payments_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_deal_payments" ADD CONSTRAINT "broker_deal_payments_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "broker_deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only this broker, like his customers (Phase 5.3): no other member, no staff, no Super Admin, not the server's own work.
GRANT SELECT, INSERT, UPDATE, DELETE ON broker_deals, broker_deal_payments TO aangan_app;
ALTER TABLE broker_deals ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE broker_deal_payments ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY broker_deals_own ON broker_deals FOR ALL TO aangan_app USING (broker_id = app_user_id())
  WITH CHECK (broker_id = app_user_id() AND (customer_id IS NULL OR EXISTS (SELECT 1 FROM broker_customers c WHERE c.id = customer_id)));
CREATE POLICY broker_deal_payments_own ON broker_deal_payments FOR ALL TO aangan_app USING (broker_id = app_user_id())
  WITH CHECK (broker_id = app_user_id() AND EXISTS (SELECT 1 FROM broker_deals d WHERE d.id = deal_id));

-- Two accounts of one broker are made one: his deals go along with his customers.
CREATE OR REPLACE FUNCTION broker_book_follow() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE broker_customers SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_customer_notes SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_visits SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_deals SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_deal_payments SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  RETURN NULL;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON broker_deals, broker_deal_payments FROM anon, authenticated;
  END IF;
END
$$;
