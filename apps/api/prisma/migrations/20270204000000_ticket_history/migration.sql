-- Phase 9.4 (P7 "Support tickets"): duplicates of one member put together, and a ticket sent on to Super Admin or the developer.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

ALTER TABLE "tickets"
  ADD COLUMN "merged_into_id" UUID,
  ADD COLUMN "escalated_to" TEXT,
  ADD COLUMN "escalated_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "tickets_escalated_to_check" CHECK ("escalated_to" IN ('ADMIN', 'DEVELOPER')),
  ADD CONSTRAINT "tickets_merged_into_id_fkey" FOREIGN KEY ("merged_into_id") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "tickets_merged_into_id_idx" ON "tickets"("merged_into_id");
CREATE INDEX "tickets_escalated_to_id_idx" ON "tickets"("escalated_to", "id");

-- As before; new: duplicates, and the two fields of "sent on".
CREATE OR REPLACE FUNCTION tickets_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  mine text[] := ARRAY['unread', 'stars', 'stars_at', 'status', 'asked_at', 'waits_since', 'closed_at', 'due_at', 'answered_at', 'updated_at'];
  team text[] := ARRAY['category', 'priority', 'status', 'assigned_to', 'due_at', 'answered_at', 'waits_since', 'closed_at', 'unread', 'updated_at', 'asked_at', 'merged_into_id', 'escalated_to', 'escalated_at'];
  frozen text[] := ARRAY['merged_into_id', 'assigned_to', 'user_id', 'unread', 'updated_at'];
  who text := COALESCE(app_role()::text, '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS NOT NULL THEN
      SELECT u.is_test INTO STRICT NEW.is_test FROM users u WHERE u.id = NEW.user_id;
    ELSIF who = 'STAFF' AND NOT app_is_system() THEN
      NEW.is_test := app_is_test();
    END IF;
    IF NOT app_is_system() AND NEW.user_id = app_user_id() AND (NEW.status <> 'NEW' OR NEW.assigned_to IS NOT NULL OR NEW.source NOT IN ('APP', 'ERROR') OR NEW.stars IS NOT NULL OR NEW.answered_at IS NOT NULL) THEN
      RAISE EXCEPTION 'a ticket starts new' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT app_is_system() AND who = 'STAFF' AND (NEW.stars IS NOT NULL OR NEW.status NOT IN ('OPEN', 'SOLVED')) THEN
      RAISE EXCEPTION 'not for staff to write' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.number <> OLD.number OR (NEW.user_id IS DISTINCT FROM OLD.user_id AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = OLD.user_id AND u.merged_into_id = NEW.user_id)) OR NEW.is_test <> OLD.is_test OR NEW.created_at <> OLD.created_at OR NEW.source <> OLD.source THEN
    RAISE EXCEPTION 'whose ticket it is stays' USING ERRCODE = 'check_violation';
  END IF;
  -- A duplicate goes on in the other ticket: what stands in it stays as it was.
  IF OLD.merged_into_id IS NOT NULL AND (NEW.merged_into_id IS NULL OR (to_jsonb(NEW) - frozen) IS DISTINCT FROM (to_jsonb(OLD) - frozen)) THEN
    RAISE EXCEPTION 'this ticket goes on in another one' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.merged_into_id IS DISTINCT FROM OLD.merged_into_id AND (NEW.status <> 'CLOSED' OR NOT EXISTS (SELECT 1 FROM tickets t
      WHERE t.id = NEW.merged_into_id AND t.id <> NEW.id AND t.merged_into_id IS NULL AND t.is_test = NEW.is_test AND t.user_id IS NOT DISTINCT FROM NEW.user_id)) THEN
    RAISE EXCEPTION 'only two tickets of the same person go together' USING ERRCODE = 'check_violation';
  END IF;
  -- The member's own ticket.
  IF NOT app_is_system() AND who NOT IN ('', 'SUPER_ADMIN', 'STAFF') THEN
    IF (to_jsonb(NEW) - mine) IS DISTINCT FROM (to_jsonb(OLD) - mine) OR (NEW.status <> OLD.status AND NEW.status <> 'OPEN')
      OR (NEW.stars IS DISTINCT FROM OLD.stars AND (OLD.stars IS NOT NULL OR OLD.status NOT IN ('SOLVED', 'CLOSED'))) THEN
      RAISE EXCEPTION 'not for the member to change' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  IF NOT app_is_system() AND who IN ('SUPER_ADMIN', 'STAFF') THEN
    -- Two accounts of one person put together (checked above): only Super Admin does that.
    IF who = 'SUPER_ADMIN' THEN
      team := team || 'user_id'::text;
    END IF;
    IF (to_jsonb(NEW) - team) IS DISTINCT FROM (to_jsonb(OLD) - team) THEN
      RAISE EXCEPTION 'not for the team to change' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to AND NEW.assigned_to IS NOT NULL THEN
      -- Only a Team Lead (or Super Admin) gives a ticket to somebody else, and only to somebody who may work on it.
      IF who = 'STAFF' AND NEW.assigned_to <> app_user_id() AND NOT app_staff_may('tickets.lead') THEN
        RAISE EXCEPTION 'only a team lead gives tickets' USING ERRCODE = 'insufficient_privilege';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM users u LEFT JOIN staff_roles r ON r.id = u.staff_role_id
        WHERE u.id = NEW.assigned_to AND u.status = 'ACTIVE' AND u.is_test = NEW.is_test AND (u.role = 'SUPER_ADMIN' OR (u.role = 'STAFF' AND 'tickets.work' = ANY (r.rights)))) THEN
        RAISE EXCEPTION 'this person has no tickets' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    -- Taken by somebody else in the meantime: an agent never takes it away.
    IF who = 'STAFF' AND OLD.assigned_to IS NOT NULL AND OLD.assigned_to <> app_user_id() AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to AND NOT app_staff_may('tickets.lead') THEN
      RAISE EXCEPTION 'somebody else has this ticket' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  -- Done: nobody else has to look at it any more.
  IF NEW.status IN ('SOLVED', 'CLOSED') THEN
    NEW.escalated_to := NULL;
    NEW.escalated_at := NULL;
  END IF;
  RETURN NEW;
END
$$;

-- Who has a ticket has its duplicates too: what was said in them belongs to it.
CREATE FUNCTION tickets_duplicates_follow() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE tickets SET assigned_to = NEW.assigned_to WHERE merged_into_id = NEW.id AND assigned_to IS DISTINCT FROM NEW.assigned_to;
  RETURN NULL;
END
$$;
CREATE TRIGGER tickets_duplicates_follow AFTER UPDATE OF assigned_to ON tickets FOR EACH ROW WHEN (NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) EXECUTE FUNCTION tickets_duplicates_follow();
