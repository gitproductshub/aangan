-- Phase 10.10 (P1 "Spam aur banned words list, reviews moderation", "Support settings"; own words in a review: his yes of 29/12/2026). Only adds. Own SQL, the same on
-- Supabase and plain PostgreSQL. The banned words and the settings of support stand in platform_settings.

-- 1. Own words of a customer about a shop. Everybody reads them, so Aangan looks first.
ALTER TABLE "ratings" ADD COLUMN "words" TEXT, ADD COLUMN "words_state" TEXT, ADD COLUMN "words_at" TIMESTAMPTZ(3), ADD COLUMN "words_reason" TEXT;
ALTER TABLE "ratings"
  ADD CONSTRAINT "ratings_words_check" CHECK (("words" IS NULL) = ("words_state" IS NULL) AND ("words" IS NULL) = ("words_at" IS NULL) AND (char_length("words") BETWEEN 3 AND 300) IS NOT FALSE),
  ADD CONSTRAINT "ratings_words_state_check" CHECK ("words_state" IN ('WAITING', 'SHOWN', 'REFUSED') AND (("words_state" = 'REFUSED') = ("words_reason" IS NOT NULL)));
CREATE INDEX "ratings_words_state_id_idx" ON "ratings"("words_state", "id") WHERE "words_state" IS NOT NULL;

CREATE FUNCTION ratings_words() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF app_is_system() OR COALESCE(app_role(), '') = 'SUPER_ADMIN' THEN
    RETURN NEW;
  END IF;
  -- Nobody lets his own words through: new words wait, old ones keep what Aangan decided.
  IF NEW.words IS NULL THEN
    NEW.words_state := NULL; NEW.words_at := NULL; NEW.words_reason := NULL;
  ELSIF TG_OP = 'INSERT' OR NEW.words IS DISTINCT FROM OLD.words THEN
    IF NOT EXISTS (SELECT 1 FROM enquiries e WHERE e.from_id = NEW.from_id AND e.to_id = NEW.to_id AND e.shop_id IS NOT NULL) THEN
      RAISE EXCEPTION 'own words are only for a shop' USING ERRCODE = 'check_violation';
    END IF;
    NEW.words_state := 'WAITING'; NEW.words_at := now(); NEW.words_reason := NULL;
  ELSE
    NEW.words_state := OLD.words_state; NEW.words_at := OLD.words_at; NEW.words_reason := OLD.words_reason;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER ratings_words BEFORE INSERT OR UPDATE ON ratings FOR EACH ROW EXECUTE FUNCTION ratings_words();

-- Super Admin hears that one waits; the customer what became of it; the shop that a new one stands there.
CREATE FUNCTION news_of_review() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF NEW.words_state = 'WAITING' THEN
    PERFORM app_tell_team('', NEW.is_test, 'WORK.REVIEW', NULL, '/app/reviews');
    RETURN NULL;
  END IF;
  PERFORM app_tell(NEW.from_id, CASE NEW.words_state WHEN 'SHOWN' THEN 'ENQUIRY.REVIEW_SHOWN' ELSE 'ENQUIRY.REVIEW_REFUSED' END, app_enquiry_page(NEW.from_id, e.id))
    FROM (SELECT x.id FROM enquiries x WHERE x.from_id = NEW.from_id AND x.to_id = NEW.to_id AND x.shop_id IS NOT NULL ORDER BY x.id DESC LIMIT 1) e;
  IF NEW.words_state = 'SHOWN' THEN
    PERFORM app_tell(NEW.to_id, 'ENQUIRY.REVIEW', '/app/ratings');
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER ratings_words_news AFTER INSERT ON ratings FOR EACH ROW WHEN (NEW.words_state = 'WAITING') EXECUTE FUNCTION news_of_review();
CREATE TRIGGER ratings_words_news_again AFTER UPDATE ON ratings FOR EACH ROW
  WHEN (NEW.words_state IS NOT NULL AND (NEW.words_state IS DISTINCT FROM OLD.words_state OR (NEW.words_state = 'WAITING' AND NEW.words IS DISTINCT FROM OLD.words))) EXECUTE FUNCTION news_of_review();

-- Who decides about unfair stars reads the words too.
DROP FUNCTION app_complaint_ratings(uuid);
CREATE FUNCTION app_complaint_ratings(complaint uuid) RETURNS TABLE (id uuid, stars int, points text[], at timestamptz, since timestamptz, given int, low int, name text, taken_out boolean, words text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT r.id, r.stars::int, r.points, r.updated_at, u.created_at,
      (SELECT count(*)::int FROM ratings o WHERE o.from_id = r.from_id), (SELECT count(*)::int FROM ratings o WHERE o.from_id = r.from_id AND o.stars <= 2),
      CASE WHEN app_role() = 'SUPER_ADMIN' THEN u.full_name::text END, r.taken_out_at IS NOT NULL, CASE WHEN r.words_state = 'SHOWN' THEN r.words END
    FROM complaints c JOIN ratings r ON r.to_id = c.from_id JOIN users u ON u.id = r.from_id
    WHERE c.id = complaint AND c.kind = 'RATING' AND c.is_test = r.is_test AND app_decides(complaint)
    ORDER BY r.taken_out_at NULLS FIRST, r.stars, r.id DESC LIMIT 20
  $$;

-- 2. "Staff ki limit": how many free days, or days on hold, staff may give at most. Super Admin chooses it (1 to 30); 7 from the start.
CREATE FUNCTION app_staff_days() RETURNS int
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$ SELECT COALESCE((SELECT LEAST(30, GREATEST(1, (s.value ->> 'days')::int)) FROM platform_settings s WHERE s.key = 'support.staff' AND s.value ->> 'days' ~ '^\d{1,2}$'), 7) $$;
ALTER TABLE "demo_gifts" DROP CONSTRAINT "demo_gifts_days", ADD CONSTRAINT "demo_gifts_days" CHECK (days BETWEEN 1 AND 30);

CREATE OR REPLACE FUNCTION app_help_free_days(member uuid, days int) RETURNS timestamptz
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  until timestamptz;
BEGIN
  IF days IS NULL OR days NOT BETWEEN 1 AND app_staff_days() OR NOT app_helps(member, 'members.demo') THEN RETURN NULL; END IF;
  INSERT INTO demo_gifts (user_id, by_id, days) SELECT u.id, app_user_id(), days FROM users u WHERE u.id = member AND u.status IN ('DEMO', 'DEMO_EXPIRED') AND u.demo_ends_at IS NOT NULL
      -- Not again through a second account that was put together with this one.
      AND NOT EXISTS (SELECT 1 FROM demo_gifts g JOIN users old ON old.id = g.user_id WHERE old.merged_into_id = member)
    ON CONFLICT (user_id) DO NOTHING;
  IF NOT FOUND THEN RETURN NULL; END IF;
  PERFORM set_config('app.system', 'on', true);
  UPDATE users u SET status = 'DEMO', demo_ends_at = GREATEST(u.demo_ends_at, now()) + days * interval '24 hours', updated_at = now()
    WHERE u.id = member RETURNING u.demo_ends_at INTO until;
  PERFORM set_config('app.system', '', true);
  RETURN until;
END
$$;
CREATE OR REPLACE FUNCTION app_help_suspend(member uuid, days int) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  before account_status;
BEGIN
  IF days IS NULL OR days NOT BETWEEN 1 AND app_staff_days() OR NOT app_helps(member, 'members.suspend') THEN RETURN NULL; END IF;
  SELECT u.status INTO before FROM users u WHERE u.id = member AND u.status IN ('PENDING', 'DEMO', 'ACTIVE', 'DEMO_EXPIRED') FOR UPDATE;
  IF before IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.system', 'on', true);
  UPDATE users SET status = 'SUSPENDED', status_before_hold = before, suspended_until = now() + days * interval '24 hours', held_by_staff = true, updated_at = now() WHERE id = member;
  PERFORM set_config('app.system', '', true);
  RETURN before::text;
END
$$;

REVOKE EXECUTE ON FUNCTION ratings_words(), news_of_review(), app_complaint_ratings(uuid), app_staff_days() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_complaint_ratings(uuid) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION ratings_words(), news_of_review(), app_complaint_ratings(uuid), app_staff_days() FROM anon, authenticated;
  END IF;
END
$$;
