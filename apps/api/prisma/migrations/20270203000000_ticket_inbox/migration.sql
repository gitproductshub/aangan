-- Phase 9.3 (P7 "Support tickets"): the inbox of the team. Who sees which ticket, what staff may change in one, and ready replies in 3 languages.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- 1. Which tickets a staff member sees: ALL, or OWN = those nobody has yet and his own (the scope of his role; a Team Lead always all). NULL = none.
CREATE FUNCTION app_ticket_scope() RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT CASE WHEN r.scope = 'OWN' AND NOT 'tickets.lead' = ANY (r.rights) THEN 'OWN' ELSE 'ALL' END
    FROM users u JOIN staff_roles r ON r.id = u.staff_role_id
    WHERE app_role() = 'STAFF' AND u.id = app_user_id() AND u.role = 'STAFF' AND u.status = 'ACTIVE' AND 'tickets.work' = ANY (r.rights)
  $$;
-- The people who may have a ticket: active, with the right, test and real apart; with how many each has now (P7 "Assign").
CREATE FUNCTION app_ticket_people() RETURNS TABLE (id uuid, name text, role_key text, role_name text, waiting integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT u.id, u.full_name::text, r.key::text, COALESCE(r.name, '')::text,
      (SELECT count(*)::int FROM tickets t WHERE t.assigned_to = u.id AND t.status IN ('NEW', 'OPEN', 'WAITING'))
    FROM users u LEFT JOIN staff_roles r ON r.id = u.staff_role_id
    WHERE (app_is_system() OR app_role() = 'SUPER_ADMIN' OR app_ticket_scope() IS NOT NULL)
      AND u.status = 'ACTIVE' AND u.is_test = app_is_test()
      AND (u.role = 'SUPER_ADMIN' OR (u.role = 'STAFF' AND 'tickets.work' = ANY (r.rights)))
  $$;

-- 2. Rules for staff. -------------------------------------------------------------------------------------------------------------------------
CREATE POLICY tickets_staff_read ON tickets FOR SELECT TO aangan_app
  USING ((SELECT app_ticket_scope()) = 'ALL' OR ((SELECT app_ticket_scope()) = 'OWN' AND (assigned_to IS NULL OR assigned_to = app_user_id())));
CREATE POLICY tickets_staff_add ON tickets FOR INSERT TO aangan_app
  WITH CHECK ((SELECT app_ticket_scope()) IS NOT NULL AND source IN ('CALL', 'WHATSAPP', 'EMAIL') AND assigned_to = app_user_id());
CREATE POLICY tickets_staff_change ON tickets FOR UPDATE TO aangan_app
  USING ((SELECT app_ticket_scope()) = 'ALL' OR ((SELECT app_ticket_scope()) = 'OWN' AND (assigned_to IS NULL OR assigned_to = app_user_id())))
  WITH CHECK ((SELECT app_ticket_scope()) = 'ALL' OR ((SELECT app_ticket_scope()) = 'OWN' AND (assigned_to IS NULL OR assigned_to = app_user_id())));
-- Who works on tickets sees the member behind one, and finds him when he calls.
DROP POLICY users_staff_read ON users;
CREATE POLICY users_staff_read ON users FOR SELECT TO aangan_app
  USING (role IN ('CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR') AND (SELECT app_staff_may('members.view', 'members.phone', 'verify.rera', 'verify.vendor', 'tickets.work')));

-- As before; new: what staff change in a ticket, and to whom it may be given.
CREATE OR REPLACE FUNCTION tickets_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  mine text[] := ARRAY['unread', 'stars', 'stars_at', 'status', 'asked_at', 'waits_since', 'closed_at', 'due_at', 'answered_at', 'updated_at'];
  team text[] := ARRAY['category', 'priority', 'status', 'assigned_to', 'due_at', 'answered_at', 'waits_since', 'closed_at', 'unread', 'updated_at'];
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
  RETURN NEW;
END
$$;

-- 3. Ready replies (P7 "Ready jawab templates 3 bhasha"): for one kind of ticket, or for all (category empty). The page to change them: Phase 9.10.
CREATE TABLE "ready_replies" (
  "id" UUID NOT NULL,
  "category" TEXT,
  "position" INTEGER NOT NULL,
  "name_en" TEXT NOT NULL,
  "name_hi" TEXT NOT NULL,
  "name_gu" TEXT NOT NULL,
  "words_en" TEXT NOT NULL,
  "words_hi" TEXT NOT NULL,
  "words_gu" TEXT NOT NULL,
  "shown" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ready_replies_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ready_replies_category_check" CHECK ("category" IN ('LOGIN', 'LISTING', 'PAYMENT', 'DEMO', 'FAKE', 'OTHER'))
);
CREATE INDEX "ready_replies_category_position_idx" ON "ready_replies"("category", "position");
GRANT SELECT, INSERT, UPDATE ON ready_replies TO aangan_app;
ALTER TABLE ready_replies ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY ready_replies_read ON ready_replies FOR SELECT TO aangan_app USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR (SELECT app_staff_may('tickets.work')));
CREATE POLICY ready_replies_add ON ready_replies FOR INSERT TO aangan_app WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');
CREATE POLICY ready_replies_change ON ready_replies FOR UPDATE TO aangan_app USING (app_is_system() OR app_role() = 'SUPER_ADMIN') WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');

INSERT INTO ready_replies (id, category, position, name_en, name_hi, name_gu, words_en, words_hi, words_gu)
SELECT gen_random_uuid(), category, position, name_en, name_hi, name_gu, words_en, words_hi, words_gu FROM (VALUES
  (NULL::text, 1, 'We look into it', 'हम देख रहे हैं', 'અમે જોઈએ છીએ',
    'Thank you for telling us. We are looking into it and will write to you here.',
    'बताने के लिए धन्यवाद। हम इसे देख रहे हैं और यहीं आपको जवाब लिखेंगे।',
    'જણાવવા બદલ આભાર. અમે આ જોઈ રહ્યા છીએ અને અહીં જ તમને જવાબ લખીશું.'),
  (NULL, 2, 'Ask for a picture', 'फ़ोटो माँगें', 'ફોટો માંગો',
    'Please send us a picture of the screen where it happens. Tap "Add a picture" under your answer.',
    'जिस स्क्रीन पर यह होता है उसकी फ़ोटो भेजें। अपने जवाब के नीचे "फ़ोटो जोड़ें" दबाएँ।',
    'જે સ્ક્રીન પર આ થાય છે તેનો ફોટો મોકલો. તમારા જવાબની નીચે "ફોટો ઉમેરો" દબાવો.'),
  (NULL, 3, 'It works again', 'अब ठीक है', 'હવે બરાબર છે',
    'It is put right. Please open the page again and look. If it is still not right, write here.',
    'यह ठीक कर दिया है। पेज दोबारा खोलकर देखें। फिर भी ठीक न हो तो यहीं लिखें।',
    'આ બરાબર કરી દીધું છે. પેજ ફરી ખોલીને જુઓ. છતાં બરાબર ન હોય તો અહીં લખો.'),
  ('LOGIN', 1, 'Code does not come', 'कोड नहीं आता', 'કોડ નથી આવતો',
    'The code goes to your email. Please look in the Spam folder too, and wait one minute before you tap "Resend". Never tell the code to anybody, also not to us.',
    'कोड आपके ईमेल पर जाता है। Spam फ़ोल्डर में भी देखें, और "दोबारा भेजें" दबाने से पहले एक मिनट रुकें। कोड किसी को न बताएँ, हमें भी नहीं।',
    'કોડ તમારા ઈમેલ પર જાય છે. Spam ફોલ્ડરમાં પણ જુઓ, અને "ફરી મોકલો" દબાવતા પહેલાં એક મિનિટ રાહ જુઓ. કોડ કોઈને ન કહો, અમને પણ નહીં.'),
  ('LOGIN', 2, 'Logged out on the other phone', 'दूसरे फ़ोन पर लॉग आउट', 'બીજા ફોનમાં લોગ આઉટ',
    'Your account works on one phone and one computer at the same time. When you log in on a new phone, the old one is logged out. If that was not you, tap the lock link in the email.',
    'आपका खाता एक समय में एक फ़ोन और एक कंप्यूटर पर चलता है। नए फ़ोन पर लॉग इन करने पर पुराना लॉग आउट हो जाता है। अगर वह आप नहीं थे, तो ईमेल में दिया लॉक लिंक दबाएँ।',
    'તમારું ખાતું એક સમયે એક ફોન અને એક કમ્પ્યુટર પર ચાલે છે. નવા ફોન પર લોગ ઇન કરો ત્યારે જૂનો લોગ આઉટ થાય છે. જો તે તમે ન હતા, તો ઈમેલમાંની લોક લિંક દબાવો.'),
  ('LISTING', 1, 'Waits for approval', 'मंज़ूरी बाकी है', 'મંજૂરી બાકી છે',
    'Your property is with our team. We look at every property before it is shown. You get the news in the app.',
    'आपकी प्रॉपर्टी हमारी टीम के पास है। दिखाने से पहले हम हर प्रॉपर्टी देखते हैं। ख़बर आपको ऐप में मिलेगी।',
    'તમારી પ્રોપર્ટી અમારી ટીમ પાસે છે. બતાવતા પહેલાં અમે દરેક પ્રોપર્ટી જોઈએ છીએ. ખબર તમને એપમાં મળશે.'),
  ('LISTING', 2, 'Photos do not come up', 'फ़ोटो नहीं आती', 'ફોટા નથી આવતા',
    'Please try with good internet, one photo after the other. Photos of the phone (JPG, PNG, HEIC) work. If one does not go, tell us which.',
    'अच्छे इंटरनेट पर एक-एक करके फ़ोटो जोड़ें। फ़ोन की फ़ोटो (JPG, PNG, HEIC) चलती है। कोई न जाए तो बताएँ कौन सी।',
    'સારા ઇન્ટરનેટ પર એક પછી એક ફોટો ઉમેરો. ફોનના ફોટા (JPG, PNG, HEIC) ચાલે છે. કોઈ ન જાય તો કહો કયો.'),
  ('LISTING', 3, 'How to correct it', 'सुधार कैसे करें', 'સુધારો કેવી રીતે કરવો',
    'Open "My property", tap the property and then "Edit". After you save, our team looks at it once more.',
    '"मेरी प्रॉपर्टी" खोलें, प्रॉपर्टी पर टैप करें, फिर "बदलें"। सेव करने के बाद हमारी टीम एक बार फिर देखती है।',
    '"મારી પ્રોપર્ટી" ખોલો, પ્રોપર્ટી પર ટેપ કરો, પછી "બદલો". સેવ કર્યા પછી અમારી ટીમ ફરી એક વાર જુએ છે.'),
  ('PAYMENT', 1, 'About plans', 'प्लान के बारे में', 'પ્લાન વિશે',
    'You see your plan under "Plan" in the menu. Aangan takes money only for its own services, never for a deal between members.',
    'आपका प्लान मेनू में "प्लान" में दिखता है। आँगन केवल अपनी सेवाओं के पैसे लेता है, सदस्यों के आपसी सौदे के कभी नहीं।',
    'તમારો પ્લાન મેનુમાં "પ્લાન" માં દેખાય છે. આંગણ ફક્ત પોતાની સેવાઓના પૈસા લે છે, સભ્યો વચ્ચેના સોદાના ક્યારેય નહીં.'),
  ('DEMO', 1, 'Free days are over', 'मुफ़्त दिन पूरे हुए', 'મફત દિવસો પૂરા થયા',
    'Your free days are over. Everything you wrote is safe. Your properties are shown again as soon as a plan runs.',
    'आपके मुफ़्त दिन पूरे हो गए हैं। आपका लिखा सब सुरक्षित है। प्लान शुरू होते ही आपकी प्रॉपर्टी फिर दिखेगी।',
    'તમારા મફત દિવસો પૂરા થયા છે. તમે લખેલું બધું સલામત છે. પ્લાન શરૂ થતાં જ તમારી પ્રોપર્ટી ફરી દેખાશે.'),
  ('DEMO', 2, 'Account waits', 'खाता इंतज़ार में है', 'ખાતું રાહ જુએ છે',
    'We are looking at your registration. As soon as your account is open you can use everything.',
    'हम आपका रजिस्ट्रेशन देख रहे हैं। खाता खुलते ही आप सब कुछ इस्तेमाल कर सकते हैं।',
    'અમે તમારું રજિસ્ટ્રેશન જોઈ રહ્યા છીએ. ખાતું ખૂલતાં જ તમે બધું વાપરી શકશો.'),
  ('FAKE', 1, 'We check it', 'हम जाँच करते हैं', 'અમે તપાસ કરીએ છીએ',
    'Thank you for telling us. We check this property now. Please do not pay anybody before you have seen the property and the papers.',
    'बताने के लिए धन्यवाद। हम अभी इस प्रॉपर्टी की जाँच करते हैं। प्रॉपर्टी और काग़ज़ देखे बिना किसी को पैसे न दें।',
    'જણાવવા બદલ આભાર. અમે હમણાં આ પ્રોપર્ટીની તપાસ કરીએ છીએ. પ્રોપર્ટી અને કાગળ જોયા વિના કોઈને પૈસા ન આપો.')
) AS t(category, position, name_en, name_hi, name_gu, words_en, words_hi, words_gu);

REVOKE EXECUTE ON FUNCTION app_ticket_scope(), app_ticket_people() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_ticket_scope(), app_ticket_people() TO aangan_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ready_replies FROM anon, authenticated;
    REVOKE ALL ON FUNCTION app_ticket_scope(), app_ticket_people() FROM anon, authenticated;
  END IF;
END
$$;
