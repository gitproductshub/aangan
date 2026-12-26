-- The private diary of a broker (P4 "Mera Private Data", V3-10; Phase 5.5): contacts, property he keeps for himself, notes with reminders, and files.
-- Names, numbers, places, prices and words are encrypted, the files too, and the database gives the rows to nobody but him.
CREATE TABLE "broker_contacts" (
    "id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name_encrypted" TEXT NOT NULL,
    "phone_encrypted" TEXT,
    "search_keys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "broker_contacts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "broker_contacts_kind_check" CHECK ("kind" IN ('CLIENT', 'OWNER', 'BROKER', 'OTHER'))
);
CREATE INDEX "broker_contacts_broker_id_kind_id_idx" ON "broker_contacts"("broker_id", "kind", "id");
CREATE INDEX "broker_contacts_broker_id_id_idx" ON "broker_contacts"("broker_id", "id");
CREATE INDEX "broker_contacts_search_keys_idx" ON "broker_contacts" USING GIN ("search_keys");
CREATE INDEX "broker_contacts_deleted_at_idx" ON "broker_contacts"("deleted_at") WHERE "deleted_at" IS NOT NULL;

CREATE TABLE "broker_properties" (
    "id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "type_id" UUID NOT NULL,
    "details_encrypted" TEXT NOT NULL,
    "search_keys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "contact_id" UUID,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "broker_properties_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "broker_properties_purpose_check" CHECK ("purpose" IN ('SELL', 'RENT'))
);
CREATE INDEX "broker_properties_broker_id_id_idx" ON "broker_properties"("broker_id", "id");
CREATE INDEX "broker_properties_search_keys_idx" ON "broker_properties" USING GIN ("search_keys");
CREATE INDEX "broker_properties_type_id_idx" ON "broker_properties"("type_id");
CREATE INDEX "broker_properties_contact_id_idx" ON "broker_properties"("contact_id");
CREATE INDEX "broker_properties_deleted_at_idx" ON "broker_properties"("deleted_at") WHERE "deleted_at" IS NOT NULL;

CREATE TABLE "broker_notes" (
    "id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "text_encrypted" TEXT NOT NULL,
    "remind_at" TIMESTAMPTZ(3),
    "done_at" TIMESTAMPTZ(3),
    "contact_id" UUID,
    "property_id" UUID,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "broker_notes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "broker_notes_about_check" CHECK ("contact_id" IS NULL OR "property_id" IS NULL)
);
CREATE INDEX "broker_notes_broker_id_id_idx" ON "broker_notes"("broker_id", "id");
CREATE INDEX "broker_notes_broker_id_remind_at_idx" ON "broker_notes"("broker_id", "remind_at");
CREATE INDEX "broker_notes_contact_id_idx" ON "broker_notes"("contact_id");
CREATE INDEX "broker_notes_property_id_idx" ON "broker_notes"("property_id");
CREATE INDEX "broker_notes_deleted_at_idx" ON "broker_notes"("deleted_at") WHERE "deleted_at" IS NOT NULL;

CREATE TABLE "broker_files" (
    "id" UUID NOT NULL,
    "broker_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name_encrypted" TEXT,
    "search_keys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "bytes" INTEGER NOT NULL,
    "property_id" UUID,
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "broker_files_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "broker_files_kind_check" CHECK ("kind" IN ('PHOTO', 'PDF'))
);
CREATE INDEX "broker_files_broker_id_id_idx" ON "broker_files"("broker_id", "id");
CREATE INDEX "broker_files_search_keys_idx" ON "broker_files" USING GIN ("search_keys");
CREATE INDEX "broker_files_property_id_id_idx" ON "broker_files"("property_id", "id");
CREATE INDEX "broker_files_deleted_at_idx" ON "broker_files"("deleted_at") WHERE "deleted_at" IS NOT NULL;

-- Files whose row is gone and that still lie in the storage: only their number, nothing about whose they were or what is in them.
CREATE TABLE "gone_files" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "gone_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "gone_files_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "broker_contacts" ADD CONSTRAINT "broker_contacts_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_properties" ADD CONSTRAINT "broker_properties_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_properties" ADD CONSTRAINT "broker_properties_type_id_fkey" FOREIGN KEY ("type_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "broker_properties" ADD CONSTRAINT "broker_properties_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "broker_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "broker_notes" ADD CONSTRAINT "broker_notes_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_notes" ADD CONSTRAINT "broker_notes_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "broker_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_notes" ADD CONSTRAINT "broker_notes_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "broker_properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_files" ADD CONSTRAINT "broker_files_broker_id_fkey" FOREIGN KEY ("broker_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "broker_files" ADD CONSTRAINT "broker_files_property_id_fkey" FOREIGN KEY ("property_id") REFERENCES "broker_properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only this broker: no other member, no staff, no Super Admin, not the server's own work. What hangs at something hangs at something of his own.
GRANT SELECT, INSERT, UPDATE, DELETE ON broker_contacts, broker_properties, broker_notes, broker_files TO aangan_app;
ALTER TABLE broker_contacts ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE broker_properties ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE broker_notes ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE broker_files ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY broker_contacts_own ON broker_contacts FOR ALL TO aangan_app USING (broker_id = app_user_id()) WITH CHECK (broker_id = app_user_id());
CREATE POLICY broker_properties_own ON broker_properties FOR ALL TO aangan_app USING (broker_id = app_user_id())
  WITH CHECK (broker_id = app_user_id() AND (contact_id IS NULL OR EXISTS (SELECT 1 FROM broker_contacts c WHERE c.id = contact_id)));
CREATE POLICY broker_notes_own ON broker_notes FOR ALL TO aangan_app USING (broker_id = app_user_id())
  WITH CHECK (broker_id = app_user_id() AND (contact_id IS NULL OR EXISTS (SELECT 1 FROM broker_contacts c WHERE c.id = contact_id))
    AND (property_id IS NULL OR EXISTS (SELECT 1 FROM broker_properties p WHERE p.id = property_id)));
CREATE POLICY broker_files_own ON broker_files FOR ALL TO aangan_app USING (broker_id = app_user_id())
  WITH CHECK (broker_id = app_user_id() AND (property_id IS NULL OR EXISTS (SELECT 1 FROM broker_properties p WHERE p.id = property_id)));

GRANT SELECT, DELETE ON gone_files TO aangan_app;
ALTER TABLE gone_files ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY gone_files_system ON gone_files FOR ALL TO aangan_app USING (app_is_system()) WITH CHECK (app_is_system());

-- However a file leaves the diary (deleted by him, with its property, with his whole account): its number is written down, and the server takes it from the storage.
CREATE FUNCTION broker_file_gone() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  INSERT INTO gone_files (id, kind) VALUES (OLD.id, OLD.kind) ON CONFLICT DO NOTHING;
  RETURN NULL;
END
$$;
REVOKE EXECUTE ON FUNCTION broker_file_gone() FROM PUBLIC;
CREATE TRIGGER broker_files_gone AFTER DELETE ON broker_files FOR EACH ROW EXECUTE FUNCTION broker_file_gone();

-- What he deleted leaves the database when "Undo" is over. The server's own work cannot read the diary; this deletes without showing anything.
CREATE FUNCTION diary_sweep(before timestamptz) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'only the server itself';
  END IF;
  DELETE FROM broker_files WHERE deleted_at < before;
  DELETE FROM broker_notes WHERE deleted_at < before;
  DELETE FROM broker_properties WHERE deleted_at < before;
  DELETE FROM broker_contacts WHERE deleted_at < before;
END
$$;
REVOKE EXECUTE ON FUNCTION diary_sweep(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION diary_sweep(timestamptz) TO aangan_app;

-- Two accounts of one broker are made one: his diary goes along with his customers and deals.
CREATE OR REPLACE FUNCTION broker_book_follow() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE broker_customers SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_customer_notes SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_visits SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_deals SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_deal_payments SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_contacts SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_properties SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_notes SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  UPDATE broker_files SET broker_id = NEW.merged_into_id WHERE broker_id = NEW.id;
  RETURN NULL;
END
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON broker_contacts, broker_properties, broker_notes, broker_files, gone_files FROM anon, authenticated;
    REVOKE EXECUTE ON FUNCTION broker_file_gone(), diary_sweep(timestamptz) FROM anon, authenticated;
  END IF;
END
$$;
