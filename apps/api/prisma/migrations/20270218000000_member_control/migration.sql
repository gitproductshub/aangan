-- Phase 10.7 (P1 Master Control, V3-2): Super Admin looks at a member's screens, closes an account, opens it again for 30 days, and deletes it for good after that.

-- 1. A closed account knows since when, and how it was before. ------------------------------------------------------------------------------
ALTER TABLE "users" ADD COLUMN "closed_at" TIMESTAMPTZ(3), ADD COLUMN "status_before_close" "account_status", ADD COLUMN "forgotten_at" TIMESTAMPTZ(3);
-- Those that are closed already get the full 30 days from today: nobody loses his way back.
UPDATE users SET closed_at = now(), status_before_close = CASE WHEN role = 'CUSTOMER' THEN 'ACTIVE' WHEN demo_ends_at IS NOT NULL THEN 'DEMO' ELSE 'PENDING' END::account_status WHERE status = 'CLOSED';
ALTER TABLE "users" ADD CONSTRAINT "users_closed_check" CHECK ((status = 'CLOSED') = (closed_at IS NOT NULL) AND (forgotten_at IS NULL OR status = 'CLOSED'));
CREATE INDEX "users_closed_at_idx" ON "users"("closed_at") WHERE "closed_at" IS NOT NULL;

CREATE FUNCTION users_closing() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'CLOSED' THEN NEW.closed_at := COALESCE(NEW.closed_at, now()); END IF;
    RETURN NEW;
  END IF;
  IF OLD.forgotten_at IS NOT NULL THEN
    RAISE EXCEPTION 'this account was deleted for good' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status = 'CLOSED' AND OLD.status <> 'CLOSED' THEN
    NEW.closed_at := now(); NEW.status_before_close := OLD.status;
  ELSIF NEW.status <> 'CLOSED' AND OLD.status = 'CLOSED' THEN
    IF OLD.closed_at <= now() - interval '30 days' THEN
      RAISE EXCEPTION 'the 30 days are over' USING ERRCODE = 'check_violation';
    END IF;
    NEW.closed_at := NULL; NEW.status_before_close := NULL;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER users_closing BEFORE INSERT OR UPDATE OF status ON users FOR EACH ROW EXECUTE FUNCTION users_closing();

-- 2. What became of a request (delete my account, a copy of my data). -----------------------------------------------------------------------
ALTER TABLE "account_requests" ADD COLUMN "outcome" TEXT CHECK (outcome IN ('OPENED', 'DELETED', 'READY'));

-- 3. A property that Aangan took away: 30 days to bring it back. The owner cannot do it, and the usual "Undo" is not this. ---------------------
ALTER TABLE "listings" ADD COLUMN "taken_away_at" TIMESTAMPTZ(3);
ALTER TABLE "listings" ADD CONSTRAINT "listings_taken_away_check" CHECK (taken_away_at IS NULL OR deleted_at IS NOT NULL);
CREATE INDEX "listings_taken_away_at_idx" ON "listings"("taken_away_at") WHERE "taken_away_at" IS NOT NULL;
CREATE FUNCTION listings_taken_away() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public
  AS $$
BEGIN
  IF current_user = 'aangan_app' AND NOT app_is_system() AND app_role() IS DISTINCT FROM 'SUPER_ADMIN'
     AND (NEW.taken_away_at IS DISTINCT FROM OLD.taken_away_at OR (OLD.taken_away_at IS NOT NULL AND NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)) THEN
    RAISE EXCEPTION 'only Super Admin takes a listing away or brings it back' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER listings_taken_away BEFORE UPDATE OF taken_away_at, deleted_at ON listings FOR EACH ROW EXECUTE FUNCTION listings_taken_away();

-- 4. "View as user" for Super Admin too. What is private stays shut for him as for staff (`app_looking`). --------------------------------------
DROP POLICY member_looks_add ON member_looks;
CREATE POLICY member_looks_add ON member_looks FOR INSERT TO aangan_app
  WITH CHECK (by_id = app_user_id() AND created_at > now() - interval '1 minute' AND created_at < now() + interval '1 minute' AND app_cares_for(user_id)
    AND (app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('members.view_as'))));

-- 5. For good, and only after the 30 days: what belongs to the member alone goes; what others have with him stays with them, without his name and number. -----
-- (Agreements, enquiries, tickets, complaints, stars and the change log are records of two sides. `demo_grants` stay: never a second free demo by itself.)
CREATE FUNCTION app_forget_member(member uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  own uuid;
BEGIN
  IF app_role() IS DISTINCT FROM 'SUPER_ADMIN' OR app_looking() OR NOT app_cares_for(member) THEN RETURN false; END IF;
  PERFORM 1 FROM users u WHERE u.id = member AND u.status = 'CLOSED' AND u.forgotten_at IS NULL AND u.closed_at <= now() - interval '30 days' FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  -- The diary of a broker (its files leave the storage by the trigger of the table).
  DELETE FROM broker_files WHERE broker_id = member;
  DELETE FROM broker_notes WHERE broker_id = member;
  DELETE FROM broker_properties WHERE broker_id = member;
  DELETE FROM broker_contacts WHERE broker_id = member;
  DELETE FROM broker_deals WHERE broker_id = member;
  DELETE FROM broker_customers WHERE broker_id = member;
  DELETE FROM broker_profiles WHERE user_id = member;
  UPDATE network_offers SET ended_at = now() WHERE owner_id = member AND ended_at IS NULL;

  -- His properties: off everywhere, without the address and the words; the photos leave the storage (`GoneFilesService`).
  UPDATE listing_files SET deleted_at = now() WHERE owner_id = member AND deleted_at IS NULL;
  DELETE FROM listing_owners WHERE broker_id = member OR listing_id IN (SELECT id FROM listings WHERE owner_id = member);
  UPDATE listings SET deleted_at = COALESCE(deleted_at, now()), taken_away_at = NULL, undo_until = NULL, address_encrypted = NULL, survey_encrypted = NULL, description = NULL, lat = NULL, lng = NULL, updated_at = now() WHERE owner_id = member;

  -- The shop of a vendor.
  SELECT id INTO own FROM vendor_shops WHERE user_id = member;
  IF own IS NOT NULL THEN
    UPDATE vendor_files SET deleted_at = now() WHERE shop_id = own AND deleted_at IS NULL;
    UPDATE vendor_services SET deleted_at = now() WHERE shop_id = own AND deleted_at IS NULL;
    DELETE FROM vendor_areas WHERE shop_id = own;
    DELETE FROM vendor_categories WHERE shop_id = own;
    UPDATE vendor_shops SET name = NULL, address = NULL, lat = NULL, lng = NULL, photo_id = NULL, updated_at = now() WHERE id = own;
  END IF;

  -- The company of a builder or a developer, its projects, buyers, land, money and papers.
  own := NULL;
  SELECT id INTO own FROM companies WHERE owner_id = member;
  IF own IS NOT NULL THEN
    UPDATE company_members SET left_at = now(), updated_at = now() WHERE company_id = own AND left_at IS NULL AND user_id IS NOT NULL;
    DELETE FROM company_members WHERE company_id = own AND user_id IS NULL;
    DELETE FROM project_leads WHERE company_id = own;
    DELETE FROM lands WHERE company_id = own;
    DELETE FROM project_money WHERE project_id IN (SELECT id FROM projects WHERE company_id = own);
    DELETE FROM locker_files WHERE project_id IN (SELECT id FROM projects WHERE company_id = own);
    UPDATE project_offers SET ended_at = now() WHERE owner_id = member AND ended_at IS NULL;
    UPDATE project_files SET deleted_at = now() WHERE deleted_at IS NULL AND project_id IN (SELECT id FROM projects WHERE company_id = own);
    UPDATE projects SET deleted_at = COALESCE(deleted_at, now()), undo_until = NULL, about = NULL, address = NULL, lat = NULL, lng = NULL, updated_at = now() WHERE company_id = own;
    UPDATE companies SET name = NULL, about = NULL, address = NULL, logo_id = NULL, banner_id = NULL, updated_at = now() WHERE id = own;
  END IF;
  UPDATE company_members SET left_at = now(), updated_at = now() WHERE user_id = member AND left_at IS NULL;

  -- What he kept, looked for and was told; his logins and devices.
  DELETE FROM saved_listings WHERE user_id = member;
  DELETE FROM seen_listings WHERE user_id = member;
  DELETE FROM requirements WHERE user_id = member;
  DELETE FROM customer_profiles WHERE user_id = member;
  DELETE FROM helper_links WHERE agreement_id IS NULL AND (owner_id = member OR helper_id = member);
  DELETE FROM news WHERE user_id = member;
  DELETE FROM news_choices WHERE user_id = member;
  DELETE FROM member_talks WHERE user_id = member;
  DELETE FROM feature_rules WHERE user_id = member;
  DELETE FROM phone_changes WHERE user_id = member;
  DELETE FROM rera_numbers WHERE user_id = member;
  DELETE FROM retired_emails WHERE user_id = member;
  DELETE FROM two_factor_backup_codes WHERE user_id = member;
  DELETE FROM idempotency_keys WHERE user_id = member;
  DELETE FROM devices WHERE user_id = member;
  UPDATE enquiries SET note_encrypted = NULL WHERE to_id = member;
  UPDATE tickets SET contact_encrypted = NULL WHERE user_id = member;

  UPDATE account_requests SET status = 'DONE', outcome = 'DELETED', handled_at = now(), handled_by = app_user_id() WHERE user_id = member AND status = 'OPEN';
  UPDATE users SET full_name = 'Deleted member', email = 'deleted-' || id || '@aangan.invalid', email_normalized = 'deleted-' || id || '@aangan.invalid', email_verified_at = NULL, google_subject_hash = NULL,
    phone_hash = NULL, phone_encrypted = NULL, phone_verified_at = NULL, city = NULL, auto_reply = NULL, referral_code = NULL, review_flags = '{}',
    two_factor_secret_encrypted = NULL, two_factor_enabled_at = NULL, two_factor_last_step = NULL, forgotten_at = now(), updated_at = now()
    WHERE id = member;
  RETURN true;
END
$$;

-- 6. The news of a request opens the page where it is decided; a member Super Admin added himself is no news to him. ------------------------------
CREATE OR REPLACE FUNCTION news_of_account() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF app_role() IS NOT DISTINCT FROM 'SUPER_ADMIN' THEN
      RETURN NULL;
    ELSIF NEW.status = 'PENDING' THEN
      PERFORM app_tell_team('', NEW.is_test, 'WORK.APPROVE', NULL, '/app/approvals');
    ELSE
      PERFORM app_tell_team('', NEW.is_test, 'WORK.MEMBER', NULL, '/app/members/' || NEW.id);
    END IF;
  ELSE
    PERFORM app_tell(NEW.id, CASE NEW.status WHEN 'DEMO' THEN 'ACCOUNT.DEMO_ON' ELSE 'ACCOUNT.ACTIVE' END, '/app');
  END IF;
  RETURN NULL;
END
$$;

CREATE OR REPLACE FUNCTION news_of_request() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE test boolean; member record;
BEGIN
  SELECT u.is_test, u.role INTO member FROM users u WHERE u.id = NEW.user_id;
  test := member.is_test;
  IF TG_TABLE_NAME = 'account_requests' THEN
    PERFORM app_tell_team('', test, 'WORK.DELETE', NULL, '/app/settings/deletions');
  ELSIF TG_TABLE_NAME = 'phone_changes' THEN
    IF TG_OP = 'INSERT' THEN
      PERFORM app_tell_team('members.phone', test, 'WORK.PHONE', '/app/settings/phones', '/app/settings/phones?open=' || NEW.id);
    ELSE
      PERFORM app_tell(NEW.user_id, CASE NEW.status WHEN 'APPROVED' THEN 'ACCOUNT.PHONE' ELSE 'ACCOUNT.PHONE_REFUSED' END, '/app/account');
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.kind = 'SHOP' THEN
      PERFORM app_tell_team('verify.vendor', test, 'WORK.SHOP', '/app/settings/shops', '/app/settings/shops?open=' || NEW.id);
    ELSE
      PERFORM app_tell_team('verify.rera', test, 'WORK.RERA', '/app/settings/rera', '/app/settings/rera?open=' || NEW.id);
    END IF;
  ELSE
    PERFORM app_tell(NEW.user_id, CASE NEW.status WHEN 'VERIFIED' THEN 'ACCOUNT.BADGE' ELSE 'ACCOUNT.BADGE_REFUSED' END,
      CASE WHEN NEW.kind = 'SHOP' THEN '/app/shop' WHEN member.role = 'BUILDER' THEN '/app/company' ELSE '/app/account' END);
  END IF;
  RETURN NULL;
END
$$;

-- His own property was taken away by Aangan, or stands there again: he hears it.
CREATE FUNCTION news_of_taken_away() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  PERFORM app_tell(NEW.owner_id, CASE WHEN NEW.taken_away_at IS NULL THEN 'LISTING.BACK' ELSE 'LISTING.TAKEN_AWAY' END, CASE WHEN NEW.taken_away_at IS NULL THEN '/app/listings/' || NEW.id ELSE '/app/listings' END);
  RETURN NULL;
END
$$;
CREATE TRIGGER listings_taken_away_news AFTER UPDATE OF taken_away_at ON listings FOR EACH ROW
  WHEN ((OLD.taken_away_at IS NULL AND NEW.taken_away_at IS NOT NULL) OR (OLD.taken_away_at IS NOT NULL AND NEW.taken_away_at IS NULL AND NEW.deleted_at IS NULL)) EXECUTE FUNCTION news_of_taken_away();

REVOKE EXECUTE ON FUNCTION users_closing(), listings_taken_away(), news_of_taken_away(), app_forget_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_forget_member(uuid) TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION users_closing(), listings_taken_away(), news_of_taken_away(), app_forget_member(uuid) FROM anon, authenticated;
  END IF;
END
$$;
