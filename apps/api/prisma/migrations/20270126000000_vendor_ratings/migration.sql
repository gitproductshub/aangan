-- Phase 8.4 (P6 "Rating and review", "Verified badge"; owner's rules of Part 8, point 9). Only adds. Own SQL, the same on Supabase and plain PostgreSQL.
-- Stars: the table of Phase 3.8 already decides who may give them (only who really asked, once per person, never himself, test and real apart).

-- 1. The badge of a shop goes the way of the RERA badge (Phase 2.6): asked, checked, given, refused, taken away, given again. What is checked is the
--    name and address of the shop: that is its business identity (V5-21). `number` holds what was checked.
ALTER TABLE "rera_numbers" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'RERA';
ALTER TABLE "rera_numbers" ADD CONSTRAINT "rera_numbers_kind_check" CHECK ("kind" IN ('RERA', 'SHOP'));
CREATE INDEX "rera_numbers_kind_status_id_idx" ON "rera_numbers"("kind", "status", "id");

CREATE FUNCTION rera_numbers_shop() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.kind <> OLD.kind OR (NEW.kind = 'SHOP' AND (NEW.number <> OLD.number OR NEW.user_id <> OLD.user_id))) THEN
    RAISE EXCEPTION 'what was asked stays' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.kind <> 'SHOP' THEN
    RETURN NEW;
  END IF;
  -- Nobody gives the badge to himself, and it stands only for the shop as it is now.
  IF NEW.status = 'VERIFIED' AND (TG_OP = 'INSERT' OR OLD.status <> 'VERIFIED') AND NOT app_is_system() AND COALESCE(app_role(), '') <> 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'only Super Admin gives this badge' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status IN ('WAITING', 'VERIFIED') AND NOT EXISTS (SELECT 1 FROM vendor_shops s WHERE s.user_id = NEW.user_id AND s.name || ', ' || s.address = NEW.number) THEN
    RAISE EXCEPTION 'not the shop as it is now' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER rera_numbers_shop BEFORE INSERT OR UPDATE ON rera_numbers FOR EACH ROW EXECUTE FUNCTION rera_numbers_shop();

-- Another name or address = another shop: the badge goes, and what waits is asked again.
CREATE FUNCTION vendor_shops_badge() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
BEGIN
  UPDATE rera_numbers SET status = CASE status WHEN 'VERIFIED' THEN 'REPLACED' ELSE 'CANCELLED' END, decided_at = COALESCE(decided_at, now())
    WHERE user_id = NEW.user_id AND kind = 'SHOP' AND status IN ('VERIFIED', 'WAITING');
  RETURN NULL;
END
$$;
CREATE TRIGGER vendor_shops_badge AFTER UPDATE OF name, address ON vendor_shops FOR EACH ROW
  WHEN (OLD.name IS DISTINCT FROM NEW.name OR OLD.address IS DISTINCT FROM NEW.address) EXECUTE FUNCTION vendor_shops_badge();

REVOKE EXECUTE ON FUNCTION rera_numbers_shop(), vendor_shops_badge() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION rera_numbers_shop(), vendor_shops_badge() FROM anon, authenticated;
  END IF;
END
$$;
