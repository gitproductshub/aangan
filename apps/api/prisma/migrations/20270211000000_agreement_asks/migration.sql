-- Phase 9.11 (V4-6 "Support reads the record of an agreement only in a dispute and with a yes of Super Admin; never the private data of a broker").
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- Staff ask in a ticket for one agreement of the member who wrote it; Super Admin says yes or no. The answer stays as it is.
CREATE TABLE "agreement_asks" (
  "id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "agreement_id" UUID NOT NULL,
  -- The number on the paper.
  "number" INTEGER NOT NULL,
  "asked_by" UUID,
  "asked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "allowed" BOOLEAN,
  "decided_at" TIMESTAMPTZ(3),
  CONSTRAINT "agreement_asks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agreement_asks_decided_check" CHECK (("allowed" IS NULL) = ("decided_at" IS NULL))
);
CREATE INDEX "agreement_asks_ticket_id_idx" ON "agreement_asks"("ticket_id");
CREATE INDEX "agreement_asks_agreement_id_idx" ON "agreement_asks"("agreement_id");
CREATE INDEX "agreement_asks_asked_by_idx" ON "agreement_asks"("asked_by");
ALTER TABLE "agreement_asks" ADD CONSTRAINT "agreement_asks_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "agreement_asks" ADD CONSTRAINT "agreement_asks_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "agreement_asks" ADD CONSTRAINT "agreement_asks_asked_by_fkey" FOREIGN KEY ("asked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Which agreement has this number, only when the member of this ticket is one of its two sides, and test stays among test. Null = none, never why.
CREATE FUNCTION app_agreement_of(ticket uuid, asked integer) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT a.id FROM tickets t JOIN agreements a ON t.user_id IN (a.from_id, a.to_id) AND a.is_test = t.is_test
  WHERE t.id = ticket AND a.number = asked AND (app_is_system() OR app_role() = 'SUPER_ADMIN' OR app_ticket_scope() IS NOT NULL)
$$;

CREATE FUNCTION agreement_asks_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.agreement_id IS DISTINCT FROM app_agreement_of(NEW.ticket_id, NEW.number) THEN
      RAISE EXCEPTION 'not an agreement of this member' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.allowed IS NOT NULL AND NOT app_is_system() THEN
      RAISE EXCEPTION 'only Super Admin says yes' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF OLD.allowed IS NOT NULL AND (to_jsonb(NEW) - 'asked_by') IS DISTINCT FROM (to_jsonb(OLD) - 'asked_by') THEN
    RAISE EXCEPTION 'this is decided' USING ERRCODE = 'check_violation';
  ELSIF (to_jsonb(NEW) - ARRAY['allowed', 'decided_at', 'asked_by']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['allowed', 'decided_at', 'asked_by']) THEN
    RAISE EXCEPTION 'what was asked stays' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER agreement_asks_guard BEFORE INSERT OR UPDATE ON agreement_asks FOR EACH ROW EXECUTE FUNCTION agreement_asks_guard();

ALTER TABLE agreement_asks ENABLE ROW LEVEL SECURITY;
ALTER TABLE agreement_asks FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON agreement_asks TO aangan_app;
-- Whoever reads the ticket as one of the team; the member himself hears nothing of it.
CREATE POLICY agreement_asks_read ON agreement_asks FOR SELECT TO aangan_app USING (
  app_is_system() OR ((app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('tickets.work'))) AND EXISTS (SELECT 1 FROM tickets t WHERE t.id = ticket_id))
);
CREATE POLICY agreement_asks_add ON agreement_asks FOR INSERT TO aangan_app WITH CHECK (
  app_is_system() OR (asked_by = app_user_id() AND (SELECT app_staff_may('tickets.work')) AND EXISTS (SELECT 1 FROM tickets t WHERE t.id = ticket_id))
);
CREATE POLICY agreement_asks_answer ON agreement_asks FOR UPDATE TO aangan_app USING (app_is_system() OR app_role() = 'SUPER_ADMIN') WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');
CREATE POLICY agreement_asks_not_for_a_look ON agreement_asks AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking())) WITH CHECK (NOT (SELECT app_looking()));

-- The record for staff: only after the yes, only while the ticket goes on, only for who has the ticket. The tables of the agreements themselves stay shut for staff.
-- `property` only when staff may see it anyway: never what a broker keeps for himself, never what his customer looks for, never a project that is not on Aangan.
CREATE FUNCTION app_agreement_for_staff(ask uuid) RETURNS jsonb
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  SELECT jsonb_build_object(
    'id', a.id, 'number', a.number, 'kind', a.kind, 'projectOfferId', a.project_offer_id, 'status', a.status, 'turnId', a.turn_id, 'answerBy', a.answer_by, 'validUntil', a.valid_until,
    'fromId', a.from_id, 'toId', a.to_id, 'fromName', a.from_name, 'toName', a.to_name, 'lastNo', a.last_no, 'agreedNo', a.agreed_no, 'acceptedAt', a.accepted_at, 'endedAt', a.ended_at, 'createdAt', a.created_at,
    'from', (SELECT jsonb_build_object('role', u.role, 'city', u.city) FROM users u WHERE u.id = a.from_id),
    'to', (SELECT jsonb_build_object('role', u.role, 'city', u.city) FROM users u WHERE u.id = a.to_id),
    'versions', (SELECT jsonb_agg(jsonb_build_object('no', v.no, 'byId', v.by_id, 'feeKind', v.fee_kind, 'fee', v.fee, 'days', v.days, 'exclusive', v.exclusive, 'words', v.words, 'createdAt', v.created_at,
      'property', CASE WHEN a.kind <> 'NEED' AND (app_staff_sees_listing(a.listing_id) OR EXISTS (SELECT 1 FROM projects p WHERE p.id = a.project_id AND p.status = 'LIVE' AND p.deleted_at IS NULL)) THEN v.property END) ORDER BY v.no DESC)
      FROM agreement_versions v WHERE v.agreement_id = a.id),
    'events', (SELECT COALESCE(jsonb_agg(jsonb_build_object('what', e.what, 'no', e.no, 'byId', e.by_id, 'at', e.at, 'note', e.note, 'termsAt', e.terms_at, 'moneyAt', e.money_at) ORDER BY e.id), '[]') FROM agreement_events e WHERE e.agreement_id = a.id)
  )
  FROM agreement_asks k
  JOIN tickets own ON own.id = k.ticket_id
  JOIN tickets t ON t.id = COALESCE(own.merged_into_id, own.id)
  JOIN agreements a ON a.id = k.agreement_id
  WHERE k.id = ask AND k.allowed AND t.status <> 'CLOSED' AND t.is_test = app_is_test() AND NOT app_looking()
    AND (app_ticket_scope() = 'ALL' OR (app_ticket_scope() = 'OWN' AND (t.assigned_to IS NULL OR t.assigned_to = app_user_id())))
$$;

REVOKE EXECUTE ON FUNCTION app_agreement_of(uuid, integer), agreement_asks_guard(), app_agreement_for_staff(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_agreement_of(uuid, integer), app_agreement_for_staff(uuid) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON agreement_asks FROM anon, authenticated;
    REVOKE ALL ON FUNCTION app_agreement_of(uuid, integer), agreement_asks_guard(), app_agreement_for_staff(uuid) FROM anon, authenticated;
  END IF;
END
$$;
