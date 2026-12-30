-- Phase 10.8 (V3-10): "Broker Private Data". Super Admin may look at the private book of the brokers he chose, only while his switch is on, with a reason and the
-- authenticator code each time. The rule stands here in the database: a look that is not private, another broker, a switch that is off or 15 minutes that are over = no row.
-- Staff never: nothing here asks for a right.

ALTER TABLE "member_looks" ADD COLUMN "private" BOOLEAN NOT NULL DEFAULT false;

-- Is this broker one of those Super Admin chose, and is the switch on? (platform_settings, key broker.private = { on, all, ids })
CREATE FUNCTION app_private_open(member uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT EXISTS (SELECT 1 FROM platform_settings s, users u WHERE s.key = 'broker.private' AND u.id = member AND u.role = 'BROKER'
      AND s.value->'on' = 'true'::jsonb AND (s.value->'all' = 'true'::jsonb OR s.value->'ids' ? member::text))
  $$;

-- The request behind this belongs to a private look that runs now, at exactly this broker.
CREATE FUNCTION app_private_look() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT EXISTS (SELECT 1 FROM member_looks l JOIN users b ON b.id = l.by_id
      WHERE l.id::text = current_setting('app.look', true) AND l.private AND l.ended_at IS NULL AND l.ends_at > now() AND l.user_id = app_user_id()
        AND b.role = 'SUPER_ADMIN' AND b.status = 'ACTIVE' AND app_private_open(l.user_id))
  $$;

DROP POLICY member_looks_add ON member_looks;
CREATE POLICY member_looks_add ON member_looks FOR INSERT TO aangan_app
  WITH CHECK (by_id = app_user_id() AND created_at > now() - interval '1 minute' AND created_at < now() + interval '1 minute' AND app_cares_for(user_id)
    AND (app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('members.view_as')))
    AND (NOT private OR (app_role() = 'SUPER_ADMIN' AND app_private_open(user_id))));

-- His book: read, never written, never deleted. Everything else stays shut for a look as before.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['broker_customers', 'broker_customer_notes', 'broker_visits', 'broker_deals', 'broker_deal_payments', 'broker_contacts', 'broker_properties', 'broker_notes', 'broker_files', 'customer_claims'] LOOP
    EXECUTE format('DROP POLICY %I ON %I', t || '_not_for_a_look', t);
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT (SELECT app_looking()) OR (SELECT app_private_look())) WITH CHECK (NOT (SELECT app_looking()))', t || '_not_for_a_look', t);
    EXECUTE format('CREATE POLICY %I ON %I AS RESTRICTIVE FOR DELETE TO aangan_app USING (NOT (SELECT app_looking()))', t || '_look_deletes_nothing', t);
  END LOOP;
END
$$;
-- What he keeps off the website.
DROP POLICY listings_not_for_a_look ON listings;
CREATE POLICY listings_not_for_a_look ON listings AS RESTRICTIVE FOR ALL TO aangan_app USING (NOT off_website OR NOT (SELECT app_looking()) OR (SELECT app_private_look())) WITH CHECK (NOT (SELECT app_looking()));

-- Switched off, or a broker taken off the list: the looks that run end at that moment, and never come back by switching on again.
CREATE FUNCTION private_looks_over() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE member_looks SET ended_at = now() WHERE private AND ended_at IS NULL AND NOT app_private_open(user_id);
  RETURN NULL;
END
$$;
CREATE TRIGGER private_looks_over AFTER INSERT OR UPDATE OF value ON platform_settings FOR EACH ROW WHEN (NEW.key = 'broker.private') EXECUTE FUNCTION private_looks_over();

REVOKE ALL ON FUNCTION app_private_open(uuid), app_private_look(), private_looks_over() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private_open(uuid), app_private_look() TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION app_private_open(uuid), app_private_look(), private_looks_over() FROM anon, authenticated;
  END IF;
END
$$;

-- Aangan's own line can change now (V4-6): the record for staff shows the words that stood there that day.
CREATE OR REPLACE FUNCTION app_agreement_for_staff(ask uuid) RETURNS jsonb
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
    'events', (SELECT COALESCE(jsonb_agg(jsonb_build_object('what', e.what, 'no', e.no, 'byId', e.by_id, 'at', e.at, 'note', e.note, 'termsAt', e.terms_at, 'moneyAt', e.money_at, 'line', e.line) ORDER BY e.id), '[]') FROM agreement_events e WHERE e.agreement_id = a.id)
  )
  FROM agreement_asks k
  JOIN tickets own ON own.id = k.ticket_id
  JOIN tickets t ON t.id = COALESCE(own.merged_into_id, own.id)
  JOIN agreements a ON a.id = k.agreement_id
  WHERE k.id = ask AND k.allowed AND t.status <> 'CLOSED' AND t.is_test = app_is_test() AND NOT app_looking()
    AND (app_ticket_scope() = 'ALL' OR (app_ticket_scope() = 'OWN' AND (t.assigned_to IS NULL OR t.assigned_to = app_user_id())))
$$;
