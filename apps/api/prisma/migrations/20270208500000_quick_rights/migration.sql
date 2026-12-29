-- "Which rights does this person have?" and "is this a test account?" are asked by the rules of nearly every table, in every question, also for members
-- who are no staff. As plain SQL functions the database planned them anew each time (the speed test of the dashboard was red on 29/12/2026). The same
-- answers as before, but the plan is kept, and somebody who is no staff is answered at once.
CREATE OR REPLACE FUNCTION app_staff_may(VARIADIC needed text[]) RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  BEGIN
    IF app_role() IS DISTINCT FROM 'STAFF' THEN
      RETURN false;
    END IF;
    RETURN EXISTS (
      SELECT 1 FROM users u JOIN staff_roles r ON r.id = u.staff_role_id
      WHERE u.id = app_user_id() AND u.role = 'STAFF' AND u.status = 'ACTIVE' AND r.rights && needed
    );
  END
  $$;
CREATE OR REPLACE FUNCTION app_is_test() RETURNS boolean
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
  AS $$
  BEGIN
    RETURN COALESCE((SELECT u.is_test FROM users u WHERE u.id = app_user_id()), false);
  END
  $$;
