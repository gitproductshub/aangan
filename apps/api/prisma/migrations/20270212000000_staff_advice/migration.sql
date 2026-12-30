-- His yes of 30/12/2026 to the questions of the Staff panel.
-- 1. "See the screen": the Team Lead has it from the start; other rights of the role stay as they are now (question 13).
UPDATE staff_roles SET rights = rights || 'members.view_as'::text, updated_at = now() WHERE key = 'lead' AND NOT 'members.view_as' = ANY (rights);

-- 2. "All fine" / "Take down" on the page of a property tells who reported it, like the page "Complaints" (question 24).
CREATE OR REPLACE FUNCTION app_complaint_tell(complaint uuid, warning boolean, new_ticket uuid, message uuid, event text, detail text, words text) RETURNS TABLE (ticket uuid, number int, member uuid)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  c complaints%ROWTYPE;
  whom uuid;
  there uuid;
  has uuid;
BEGIN
  -- Who may answer the reports on the page of a property answers who reported it too, and nothing else.
  IF NOT app_decides(complaint) AND NOT (NOT warning AND app_staff_may('listings.approve', 'listings.check')
      AND EXISTS (SELECT 1 FROM complaints x WHERE x.id = complaint AND x.kind = 'LISTING' AND x.done_at IS NULL AND x.is_test = app_is_test())) THEN RETURN; END IF;
  SELECT * INTO STRICT c FROM complaints x WHERE x.id = complaint;
  whom := CASE WHEN warning THEN c.about_id ELSE c.from_id END;
  IF whom IS NULL OR EXISTS (SELECT 1 FROM users u WHERE u.id = whom AND u.status = 'CLOSED') THEN RETURN; END IF;
  -- He answers it: then it comes to who decided, if that one works on tickets; one of a test account stays with the test staff.
  has := CASE WHEN (app_role() = 'SUPER_ADMIN' AND NOT c.is_test) OR app_ticket_scope() IS NOT NULL THEN app_user_id() END;
  PERFORM set_config('app.system', 'on', true);
  IF NOT warning AND c.ticket_id IS NOT NULL THEN
    SELECT COALESCE(t.merged_into_id, t.id) INTO there FROM tickets t WHERE t.id = c.ticket_id;
    UPDATE tickets t SET status = 'SOLVED', answered_at = COALESCE(t.answered_at, now()), waits_since = now(), closed_at = NULL, unread = true, assigned_to = COALESCE(t.assigned_to, has), updated_at = now() WHERE t.id = there;
  ELSE
    there := new_ticket;
    INSERT INTO tickets (id, user_id, source, category, status, listing_id, assigned_to, due_at, answered_at, waits_since, unread)
      VALUES (there, whom, 'AANGAN', CASE WHEN warning THEN 'WARNING' ELSE 'FAKE' END, 'SOLVED', c.listing_id, has, now(), now(), now(), true);
  END IF;
  INSERT INTO ticket_messages (id, ticket_id, from_id, side, event, detail, words_encrypted) VALUES (message, there, app_user_id(), 'STAFF', event, detail, words);
  PERFORM set_config('app.system', '', true);
  RETURN QUERY SELECT t.id, t.number, t.user_id FROM tickets t WHERE t.id = there;
END
$$;
