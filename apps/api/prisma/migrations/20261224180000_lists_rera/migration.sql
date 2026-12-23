-- Lists of Super Admin (category, city, area, vendor category; P1 Master data) and RERA badge (P1 Members); Phase 2.6.
-- Plain SQL: runs the same on Supabase and plain PostgreSQL. Only two new tables, so the running old version keeps working.

-- 1. The lists ------------------------------------------------------------------------------------------------------------
CREATE TABLE "list_entries" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "parent_id" UUID,
    "name_en" TEXT NOT NULL,
    "name_hi" TEXT,
    "name_gu" TEXT,
    "hidden_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "list_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "list_entries_kind_check" CHECK ("kind" IN ('PROPERTY', 'VENDOR', 'CITY', 'AREA')),
    -- An area lies in a city; everything else stands alone.
    CONSTRAINT "list_entries_parent_check" CHECK (("kind" = 'AREA') = ("parent_id" IS NOT NULL)),
    CONSTRAINT "list_entries_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "list_entries"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- The same name once per list (areas: once per city).
CREATE UNIQUE INDEX "list_entries_name_key" ON "list_entries"("kind", COALESCE("parent_id", '00000000-0000-0000-0000-000000000000'), lower("name_en"));
CREATE INDEX "list_entries_kind_parent_id_id_idx" ON "list_entries"("kind", "parent_id", "id");
CREATE INDEX "list_entries_parent_id_idx" ON "list_entries"("parent_id");

GRANT SELECT, INSERT, UPDATE ON list_entries TO aangan_app;
ALTER TABLE list_entries ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- Nothing private: every form and search reads them. Only Super Admin writes. Never deleted, only hidden.
CREATE POLICY list_entries_read ON list_entries FOR SELECT TO aangan_app USING (true);
CREATE POLICY list_entries_insert ON list_entries FOR INSERT TO aangan_app
  WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');
CREATE POLICY list_entries_update ON list_entries FOR UPDATE TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN') WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');

-- Start: property types of the locked website and the PDF, vendor categories of the PDF (P6), Junagadh as the first city.
INSERT INTO list_entries ("id", "kind", "name_en", "name_hi", "name_gu") VALUES
  ('01992000-0000-7000-8000-000000000101', 'PROPERTY', 'Flat', 'फ्लैट', 'ફ્લેટ'),
  ('01992000-0000-7000-8000-000000000102', 'PROPERTY', 'House', 'घर', 'ઘર'),
  ('01992000-0000-7000-8000-000000000103', 'PROPERTY', 'Bungalow', 'बंगला', 'બંગલો'),
  ('01992000-0000-7000-8000-000000000104', 'PROPERTY', 'Plot', 'प्लॉट', 'પ્લોટ'),
  ('01992000-0000-7000-8000-000000000105', 'PROPERTY', 'Land', 'ज़मीन', 'જમીન'),
  ('01992000-0000-7000-8000-000000000106', 'PROPERTY', 'Farm', 'खेत', 'ખેતર'),
  ('01992000-0000-7000-8000-000000000107', 'PROPERTY', 'Shop', 'दुकान', 'દુકાન'),
  ('01992000-0000-7000-8000-000000000108', 'PROPERTY', 'Office', 'ऑफ़िस', 'ઑફિસ'),
  ('01992000-0000-7000-8000-000000000109', 'PROPERTY', 'Factory', 'फैक्ट्री', 'ફેક્ટરી'),
  ('01992000-0000-7000-8000-000000000201', 'VENDOR', 'Local advertiser', 'लोकल विज्ञापनदाता', 'લોકલ જાહેરાતકર્તા'),
  ('01992000-0000-7000-8000-000000000202', 'VENDOR', 'Architect', 'आर्किटेक्ट', 'આર્કિટેક્ટ'),
  ('01992000-0000-7000-8000-000000000203', 'VENDOR', 'Interior designer', 'इंटीरियर डिज़ाइनर', 'ઇન્ટિરિયર ડિઝાઇનર'),
  ('01992000-0000-7000-8000-000000000204', 'VENDOR', 'Land surveyor', 'ज़मीन सर्वेयर', 'જમીન સર્વેયર'),
  ('01992000-0000-7000-8000-000000000205', 'VENDOR', 'Plywood / laminate (hardware) shop', 'प्लाईवुड / लैमिनेट (हार्डवेयर) दुकान', 'પ્લાયવુડ / લેમિનેટ (હાર્ડવેર) દુકાન'),
  ('01992000-0000-7000-8000-000000000206', 'VENDOR', 'Electric shop', 'इलेक्ट्रिक दुकान', 'ઇલેક્ટ્રિક દુકાન'),
  ('01992000-0000-7000-8000-000000000207', 'VENDOR', 'POP / painter / mason', 'POP / पेंटर / मिस्त्री', 'POP / પેઇન્ટર / મિસ્ત્રી'),
  ('01992000-0000-7000-8000-000000000208', 'VENDOR', 'Home appliances', 'घर के उपकरण', 'ઘરનાં ઉપકરણો'),
  ('01992000-0000-7000-8000-000000000209', 'VENDOR', 'Furniture', 'फर्नीचर', 'ફર્નિચર'),
  ('01992000-0000-7000-8000-000000000210', 'VENDOR', 'Ceramic / tiles shop', 'सिरेमिक / टाइल्स दुकान', 'સિરામિક / ટાઇલ્સ દુકાન'),
  ('01992000-0000-7000-8000-000000000211', 'VENDOR', 'Colour / paint shop', 'रंग / पेंट दुकान', 'રંગ / પેઇન્ટ દુકાન'),
  ('01992000-0000-7000-8000-000000000212', 'VENDOR', 'Farming and machinery shop', 'खेती और मशीनरी दुकान', 'ખેતી અને મશીનરી દુકાન'),
  ('01992000-0000-7000-8000-000000000213', 'VENDOR', 'Solar / safety', 'सोलर / सेफ्टी', 'સોલાર / સેફ્ટી'),
  ('01992000-0000-7000-8000-000000000301', 'CITY', 'Junagadh', 'जूनागढ़', 'જૂનાગઢ');

-- 2. RERA number: the builder / developer writes it, Super Admin or staff checks it and gives the badge -----------------------
CREATE TABLE "rera_numbers" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'WAITING',
    "reason" TEXT,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rera_numbers_pkey" PRIMARY KEY ("id"),
    -- REPLACED: a newer number of the same member got the badge. REMOVED: the badge was taken away.
    CONSTRAINT "rera_numbers_status_check" CHECK ("status" IN ('WAITING', 'VERIFIED', 'REFUSED', 'CANCELLED', 'REPLACED', 'REMOVED')),
    CONSTRAINT "rera_numbers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- One open number and one badge per member.
CREATE UNIQUE INDEX "rera_numbers_waiting_key" ON "rera_numbers"("user_id") WHERE "status" = 'WAITING';
CREATE UNIQUE INDEX "rera_numbers_verified_key" ON "rera_numbers"("user_id") WHERE "status" = 'VERIFIED';
CREATE INDEX "rera_numbers_user_id_id_idx" ON "rera_numbers"("user_id", "id");
CREATE INDEX "rera_numbers_status_id_idx" ON "rera_numbers"("status", "id");
CREATE INDEX "rera_numbers_number_idx" ON "rera_numbers"("number");

GRANT SELECT, INSERT, UPDATE ON rera_numbers TO aangan_app;
ALTER TABLE rera_numbers ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY rera_numbers_access ON rera_numbers FOR ALL TO aangan_app
  USING (app_can_access_user(user_id)) WITH CHECK (app_can_access_user(user_id));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON list_entries, rera_numbers FROM anon, authenticated;
  END IF;
END
$$;
