-- Phase 10.1 (V4-11 notifications, Common p3 "Notification center aur preferences"): what a member is told, on which phones, and what he does not want to hear.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- One row = one thing somebody is told. Never a name, a number or a word of anybody: `kind` picks the text, `link` the page.
-- The part of `kind` before the dot is the group the member can switch off (ACCOUNT and AGREEMENT never).
CREATE TABLE "news" (
  "id" UUID NOT NULL DEFAULT app_uuid7(),
  "user_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "link" TEXT NOT NULL,
  -- A number for the text ("Ticket 1007"), nothing else.
  "number" INTEGER,
  -- For what is told only once ("demo ends in 2 days").
  "once" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "read_at" TIMESTAMPTZ(3),
  -- The queue took it: the open screens were told and it went to the phones.
  "sent_at" TIMESTAMPTZ(3),
  CONSTRAINT "news_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "news_kind_check" CHECK ("kind" ~ '^[A-Z]+\.[A-Z_]+$'),
  CONSTRAINT "news_link_check" CHECK ("link" ~ '^/app(/|$|\?)' AND length("link") <= 300)
);
CREATE INDEX "news_user_id_id_idx" ON "news"("user_id", "id");
CREATE INDEX "news_unread_idx" ON "news"("user_id") WHERE "read_at" IS NULL;
CREATE INDEX "news_waiting_idx" ON "news"("id") WHERE "sent_at" IS NULL;
CREATE INDEX "news_created_at_idx" ON "news"("created_at");
CREATE UNIQUE INDEX "news_once_idx" ON "news"("user_id", "once") WHERE "once" IS NOT NULL;
ALTER TABLE "news" ADD CONSTRAINT "news_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A phone or computer that shows it, also when the app is closed. It hangs on a login: logged out there = nothing goes there any more.
CREATE TABLE "news_devices" (
  "id" UUID NOT NULL DEFAULT app_uuid7(),
  "user_id" UUID NOT NULL,
  "session_id" UUID NOT NULL,
  -- Keyed hash of the address at the push company, and address + keys encrypted.
  "address_hash" TEXT NOT NULL,
  "address_encrypted" TEXT NOT NULL,
  "locale" TEXT NOT NULL,
  "failures" SMALLINT NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "news_devices_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "news_devices_locale_check" CHECK ("locale" IN ('en', 'hi', 'gu'))
);
CREATE UNIQUE INDEX "news_devices_user_id_address_hash_key" ON "news_devices"("user_id", "address_hash");
CREATE INDEX "news_devices_address_hash_idx" ON "news_devices"("address_hash");
CREATE INDEX "news_devices_session_id_idx" ON "news_devices"("session_id");
ALTER TABLE "news_devices" ADD CONSTRAINT "news_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "news_devices" ADD CONSTRAINT "news_devices_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- What a member does not want to hear. No row = everything.
CREATE TABLE "news_choices" (
  "user_id" UUID NOT NULL,
  "off" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "news_choices_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "news_choices_off_check" CHECK ("off" <@ ARRAY['LISTING', 'ENQUIRY', 'REMINDER', 'SUPPORT', 'WORK'])
);
ALTER TABLE "news_choices" ADD CONSTRAINT "news_choices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The one way in. Not given to the app: only the triggers here call it, so no fault in the API can send words to somebody.
-- Nobody hears of what he did himself, of what he switched off, or twice of the same thing within ten minutes while it is unread.
CREATE FUNCTION app_tell(who uuid, kind text, link text, number integer DEFAULT NULL, once text DEFAULT NULL) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF who IS NULL OR who = app_user_id()
    OR NOT EXISTS (SELECT 1 FROM users u WHERE u.id = who AND u.status <> 'CLOSED')
    OR EXISTS (SELECT 1 FROM news_choices c WHERE c.user_id = who AND split_part(app_tell.kind, '.', 1) = ANY (c.off))
    OR EXISTS (SELECT 1 FROM news n WHERE n.user_id = who AND n.read_at IS NULL AND n.kind = app_tell.kind AND n.link = app_tell.link AND n.created_at > now() - interval '10 minutes')
  THEN RETURN; END IF;
  INSERT INTO news (user_id, kind, link, number, once) VALUES (who, app_tell.kind, app_tell.link, app_tell.number, app_tell.once) ON CONFLICT DO NOTHING;
END
$$;

-- Support answered, or a ticket is solved. "Solved" says the answer with it. (Not for the test tickets, which are made with a past.)
CREATE FUNCTION news_of_ticket() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE of_ticket record; page text;
BEGIN
  SELECT COALESCE(t.merged_into_id, t.id) AS id, t.user_id, t.number INTO of_ticket FROM tickets t WHERE t.id = NEW.ticket_id;
  page := '/app/my-tickets/' || of_ticket.id;
  IF NEW.event = 'SOLVED' THEN
    DELETE FROM news n WHERE n.user_id = of_ticket.user_id AND n.kind = 'SUPPORT.ANSWER' AND n.link = page AND n.sent_at IS NULL;
    PERFORM app_tell(of_ticket.user_id, 'SUPPORT.SOLVED', page, of_ticket.number);
  ELSE
    PERFORM app_tell(of_ticket.user_id, 'SUPPORT.ANSWER', page, of_ticket.number);
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER ticket_messages_news AFTER INSERT ON ticket_messages FOR EACH ROW
  WHEN (NEW.side = 'STAFF' AND NOT NEW.internal AND NEW.created_at > now() - interval '1 hour' AND (NEW.event = 'SOLVED' OR (NEW.event IS NULL AND NEW.words_encrypted IS NOT NULL))) EXECUTE FUNCTION news_of_ticket();

-- Somebody asked about a property or a shop. (Projects: the customer of the company, Phase 10.2.)
CREATE FUNCTION news_of_enquiry() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  PERFORM app_tell(NEW.to_id, 'ENQUIRY.NEW', '/app/enquiries/' || NEW.id);
  RETURN NULL;
END
$$;
CREATE TRIGGER enquiries_news AFTER INSERT ON enquiries FOR EACH ROW WHEN (NEW.project_id IS NULL AND NEW.created_at > now() - interval '1 hour') EXECUTE FUNCTION news_of_enquiry();

-- Aangan looked at a property.
CREATE FUNCTION news_of_listing() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  PERFORM app_tell(NEW.owner_id, CASE NEW.status WHEN 'LIVE' THEN 'LISTING.LIVE' ELSE 'LISTING.REFUSED' END, '/app/listings/' || NEW.id);
  RETURN NULL;
END
$$;
CREATE TRIGGER listings_news AFTER UPDATE OF status ON listings FOR EACH ROW
  WHEN (OLD.status = 'WAITING' AND NEW.status IN ('LIVE', 'REJECTED')) EXECUTE FUNCTION news_of_listing();

-- A member only marks his own as read; what he was told stays as it is.
CREATE FUNCTION news_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NOT app_is_system() AND (to_jsonb(NEW) - 'read_at') IS DISTINCT FROM (to_jsonb(OLD) - 'read_at') THEN
    RAISE EXCEPTION 'only read or not' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER news_guard BEFORE UPDATE ON news FOR EACH ROW EXECUTE FUNCTION news_guard();

ALTER TABLE news ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE news_devices ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE news_choices ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE, DELETE ON news TO aangan_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON news_devices, news_choices TO aangan_app;
-- Only his own, also for Super Admin: what others are told is their business.
CREATE POLICY news_own ON news TO aangan_app USING (app_is_system() OR user_id = app_user_id()) WITH CHECK (app_is_system() OR user_id = app_user_id());
CREATE POLICY news_devices_own ON news_devices TO aangan_app USING (app_is_system() OR user_id = app_user_id()) WITH CHECK (app_is_system() OR user_id = app_user_id());
CREATE POLICY news_choices_own ON news_choices TO aangan_app USING (app_is_system() OR user_id = app_user_id()) WITH CHECK (app_is_system() OR user_id = app_user_id());
CREATE POLICY news_not_for_a_look ON news AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));
CREATE POLICY news_devices_not_for_a_look ON news_devices AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));
CREATE POLICY news_choices_not_for_a_look ON news_choices AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));

REVOKE EXECUTE ON FUNCTION app_tell(uuid, text, text, integer, text), news_of_ticket(), news_of_enquiry(), news_of_listing(), news_guard() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON news, news_devices, news_choices FROM anon, authenticated;
    REVOKE ALL ON FUNCTION app_tell(uuid, text, text, integer, text), news_of_ticket(), news_of_enquiry(), news_of_listing(), news_guard() FROM anon, authenticated;
  END IF;
END
$$;
