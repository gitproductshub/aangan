-- Phase 9.2 (Common p4 "Madad aur Support"; P7 "Support tickets"): what a member tells Aangan, the answers, and the questions with answers of the help page.
-- Only adds. Own SQL, the same on Supabase and plain PostgreSQL.

-- 1. A ticket: one problem of one member, or of somebody from the website who has no account (then the contact stands here, encrypted). ------
CREATE SEQUENCE ticket_numbers AS INTEGER START 1001;
CREATE TABLE "tickets" (
  "id" UUID NOT NULL,
  "number" INTEGER NOT NULL DEFAULT nextval('ticket_numbers'),
  "user_id" UUID,
  "contact_encrypted" TEXT,
  "is_test" BOOLEAN NOT NULL DEFAULT false,
  "source" TEXT NOT NULL DEFAULT 'APP',
  "category" TEXT NOT NULL,
  "priority" TEXT NOT NULL DEFAULT 'NORMAL',
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "screen" TEXT,
  "listing_id" UUID,
  "error_code" TEXT,
  "device" TEXT,
  "app_version" TEXT,
  "assigned_to" UUID,
  "due_at" TIMESTAMPTZ(3) NOT NULL,
  "answered_at" TIMESTAMPTZ(3),
  "asked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "waits_since" TIMESTAMPTZ(3),
  "closed_at" TIMESTAMPTZ(3),
  "unread" BOOLEAN NOT NULL DEFAULT false,
  "stars" INTEGER,
  "stars_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tickets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "tickets_who_check" CHECK ("user_id" IS NOT NULL OR "contact_encrypted" IS NOT NULL),
  CONSTRAINT "tickets_source_check" CHECK ("source" IN ('APP', 'ERROR', 'WEBSITE', 'CALL', 'WHATSAPP', 'EMAIL')),
  CONSTRAINT "tickets_category_check" CHECK ("category" IN ('LOGIN', 'LISTING', 'PAYMENT', 'DEMO', 'FAKE', 'OTHER')),
  CONSTRAINT "tickets_priority_check" CHECK ("priority" IN ('NORMAL', 'URGENT')),
  CONSTRAINT "tickets_status_check" CHECK ("status" IN ('NEW', 'OPEN', 'WAITING', 'SOLVED', 'CLOSED')),
  CONSTRAINT "tickets_stars_check" CHECK ("stars" BETWEEN 1 AND 5)
);
ALTER SEQUENCE ticket_numbers OWNED BY tickets.number;
CREATE UNIQUE INDEX "tickets_number_key" ON "tickets"("number");
CREATE INDEX "tickets_user_id_id_idx" ON "tickets"("user_id", "id");
CREATE INDEX "tickets_status_id_idx" ON "tickets"("status", "id");
CREATE INDEX "tickets_assigned_to_status_id_idx" ON "tickets"("assigned_to", "status", "id");
CREATE INDEX "tickets_listing_id_idx" ON "tickets"("listing_id");
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 2. What was said, by whom, and what happened (event). Nothing here is ever changed or taken away. `internal`: only for the people of Aangan.
CREATE TABLE "ticket_messages" (
  "id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "from_id" UUID,
  "side" TEXT NOT NULL,
  "internal" BOOLEAN NOT NULL DEFAULT false,
  "words_encrypted" TEXT,
  "event" TEXT,
  "detail" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ticket_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ticket_messages_side_check" CHECK ("side" IN ('MEMBER', 'STAFF', 'SYSTEM')),
  CONSTRAINT "ticket_messages_words_check" CHECK ("words_encrypted" IS NOT NULL OR "event" IS NOT NULL)
);
CREATE INDEX "ticket_messages_ticket_id_id_idx" ON "ticket_messages"("ticket_id", "id");
ALTER TABLE "ticket_messages" ADD CONSTRAINT "ticket_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ticket_messages" ADD CONSTRAINT "ticket_messages_from_id_fkey" FOREIGN KEY ("from_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Screenshots and papers. They lie encrypted in the storage, like the files of a diary, and come only through the API.
CREATE TABLE "ticket_files" (
  "id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "message_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "bytes" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ticket_files_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ticket_files_kind_check" CHECK ("kind" IN ('PHOTO', 'PDF'))
);
CREATE INDEX "ticket_files_ticket_id_idx" ON "ticket_files"("ticket_id");
CREATE INDEX "ticket_files_message_id_idx" ON "ticket_files"("message_id");
ALTER TABLE "ticket_files" ADD CONSTRAINT "ticket_files_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ticket_files" ADD CONSTRAINT "ticket_files_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "ticket_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4. Who a ticket belongs to stays for good (two accounts of one person merged: it goes along); test and real stay apart; a member writes, rates and opens again, nothing else. ----------------
CREATE FUNCTION tickets_guard() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
  AS $$
DECLARE
  mine text[] := ARRAY['unread', 'stars', 'stars_at', 'status', 'asked_at', 'waits_since', 'closed_at', 'due_at', 'answered_at', 'updated_at'];
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.user_id IS NOT NULL THEN
      SELECT u.is_test INTO STRICT NEW.is_test FROM users u WHERE u.id = NEW.user_id;
    END IF;
    IF NOT app_is_system() AND NEW.user_id = app_user_id() AND (NEW.status <> 'NEW' OR NEW.assigned_to IS NOT NULL OR NEW.source NOT IN ('APP', 'ERROR') OR NEW.stars IS NOT NULL OR NEW.answered_at IS NOT NULL) THEN
      RAISE EXCEPTION 'a ticket starts new' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.number <> OLD.number OR (NEW.user_id IS DISTINCT FROM OLD.user_id AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = OLD.user_id AND u.merged_into_id = NEW.user_id)) OR NEW.is_test <> OLD.is_test OR NEW.created_at <> OLD.created_at OR NEW.source <> OLD.source THEN
    RAISE EXCEPTION 'whose ticket it is stays' USING ERRCODE = 'check_violation';
  END IF;
  -- The member's own ticket.
  IF NOT app_is_system() AND COALESCE(app_role()::text, '') NOT IN ('', 'SUPER_ADMIN', 'STAFF') THEN
    IF (to_jsonb(NEW) - mine) IS DISTINCT FROM (to_jsonb(OLD) - mine) OR (NEW.status <> OLD.status AND NEW.status <> 'OPEN')
      OR (NEW.stars IS DISTINCT FROM OLD.stars AND (OLD.stars IS NOT NULL OR OLD.status NOT IN ('SOLVED', 'CLOSED'))) THEN
      RAISE EXCEPTION 'not for the member to change' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER tickets_guard BEFORE INSERT OR UPDATE ON tickets FOR EACH ROW EXECUTE FUNCTION tickets_guard();

GRANT USAGE ON SEQUENCE ticket_numbers TO aangan_app;
GRANT SELECT, INSERT, UPDATE ON tickets TO aangan_app;
GRANT SELECT, INSERT ON ticket_messages, ticket_files TO aangan_app;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE ticket_messages ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE ticket_files ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
-- `user_id` is empty for somebody without an account: only the server itself and Super Admin (staff: Phase 9.3).
CREATE POLICY tickets_access ON tickets FOR ALL TO aangan_app
  USING (app_is_system() OR app_role() = 'SUPER_ADMIN' OR user_id = app_user_id()) WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN' OR user_id = app_user_id());
CREATE POLICY tickets_test_apart ON tickets AS RESTRICTIVE FOR ALL TO aangan_app
  USING (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test())) WITH CHECK (app_is_system() OR app_tests() OR is_test = (SELECT app_is_test()));
-- What was said goes with the ticket: who sees it sees them, except the notes of the team.
CREATE POLICY ticket_messages_read ON ticket_messages FOR SELECT TO aangan_app
  USING (EXISTS (SELECT 1 FROM tickets t WHERE t.id = ticket_id) AND (NOT internal OR app_is_system() OR app_role() IN ('SUPER_ADMIN', 'STAFF')));
CREATE POLICY ticket_messages_add ON ticket_messages FOR INSERT TO aangan_app
  WITH CHECK (EXISTS (SELECT 1 FROM tickets t WHERE t.id = ticket_id) AND (app_is_system() OR (from_id = app_user_id() AND CASE WHEN app_role() IN ('SUPER_ADMIN', 'STAFF') THEN side IN ('STAFF', 'SYSTEM') ELSE side = 'MEMBER' AND NOT internal AND (event IS NULL OR event IN ('REOPENED', 'RATED')) END)));
CREATE POLICY ticket_files_read ON ticket_files FOR SELECT TO aangan_app USING (EXISTS (SELECT 1 FROM ticket_messages m WHERE m.id = message_id));
CREATE POLICY ticket_files_add ON ticket_files FOR INSERT TO aangan_app
  WITH CHECK (EXISTS (SELECT 1 FROM ticket_messages m WHERE m.id = message_id AND m.ticket_id = ticket_files.ticket_id AND (app_is_system() OR m.from_id = app_user_id())));

-- 5. Questions and answers of the help page, for the roles named (3 languages). A video only where a real link was put in. -------------------
CREATE TABLE "help_articles" (
  "id" UUID NOT NULL,
  "topic" TEXT NOT NULL,
  "roles" TEXT[] NOT NULL,
  "position" INTEGER NOT NULL,
  "question_en" TEXT NOT NULL,
  "question_hi" TEXT NOT NULL,
  "question_gu" TEXT NOT NULL,
  "answer_en" TEXT NOT NULL,
  "answer_hi" TEXT NOT NULL,
  "answer_gu" TEXT NOT NULL,
  "video_url" TEXT,
  "shown" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "help_articles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "help_articles_topic_check" CHECK ("topic" IN ('FIND', 'SELL', 'PEOPLE', 'PROJECT', 'PRIVATE', 'SHOP', 'ACCOUNT', 'MONEY'))
);
CREATE INDEX "help_articles_topic_position_idx" ON "help_articles"("topic", "position");
GRANT SELECT, INSERT, UPDATE ON help_articles TO aangan_app;
ALTER TABLE help_articles ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
CREATE POLICY help_articles_read ON help_articles FOR SELECT TO aangan_app USING (shown OR app_is_system() OR app_role() = 'SUPER_ADMIN');
CREATE POLICY help_articles_add ON help_articles FOR INSERT TO aangan_app WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');
CREATE POLICY help_articles_change ON help_articles FOR UPDATE TO aangan_app USING (app_is_system() OR app_role() = 'SUPER_ADMIN') WITH CHECK (app_is_system() OR app_role() = 'SUPER_ADMIN');

-- The answers that stood in the texts of the website for the customer (Phase 3.8), and the first ones of the other roles. The page to change them: Phase 9.10.
INSERT INTO "help_articles" ("id", "topic", "roles", "position", "question_en", "question_hi", "question_gu", "answer_en", "answer_hi", "answer_gu", "updated_at") VALUES
  ('01992b00-0000-7000-8000-000000000001', 'FIND', ARRAY['CUSTOMER'], 10, 'When do I see the phone number of the owner?', 'मालिक का फ़ोन नंबर कब दिखता है?', 'માલિકનો ફોન નંબર ક્યારે દેખાય?', 'Open the property and tap Call or WhatsApp. Your name and number go to the owner, then the number of the owner opens for you.', 'प्रॉपर्टी खोलें और कॉल या WhatsApp दबाएँ। आपका नाम और नंबर मालिक को जाता है, फिर मालिक का नंबर आपके लिए खुलता है।', 'પ્રોપર્ટી ખોલો અને કૉલ કે WhatsApp દબાવો. તમારું નામ અને નંબર માલિકને જાય છે, પછી માલિકનો નંબર તમારા માટે ખૂલે છે.', now()),
  ('01992b00-0000-7000-8000-000000000002', 'FIND', ARRAY['CUSTOMER'], 20, 'Why do I not see the exact address?', 'पूरा पता क्यों नहीं दिखता?', 'પૂરું સરનામું કેમ દેખાતું નથી?', 'For the safety of the owner. You see the area and a circle on the map. The owner tells you the place when you talk.', 'मालिक की सुरक्षा के लिए। आपको इलाका और नक्शे पर एक घेरा दिखता है। सही जगह मालिक बात होने पर बताते हैं।', 'માલિકની સલામતી માટે. તમને વિસ્તાર અને નકશા પર એક વર્તુળ દેખાય છે. સાચી જગ્યા માલિક વાત થાય ત્યારે કહે છે.', now()),
  ('01992b00-0000-7000-8000-000000000003', 'FIND', ARRAY['CUSTOMER'], 30, 'How do I fix a visit?', 'देखने का समय कैसे लें?', 'જોવાનો સમય કેવી રીતે લેવો?', 'On the page of the property tap "Book a visit" and choose a day and a time. The owner says yes or gives another time.', 'प्रॉपर्टी के पेज पर "देखने का समय लें" दबाएँ, दिन और समय चुनें। मालिक हाँ कहते हैं या दूसरा समय देते हैं।', 'પ્રોપર્ટીના પેજ પર "જોવાનો સમય લો" દબાવો, દિવસ અને સમય પસંદ કરો. માલિક હા કહે છે કે બીજો સમય આપે છે.', now()),
  ('01992b00-0000-7000-8000-000000000004', 'FIND', ARRAY['CUSTOMER'], 40, 'A property is sold or fake. What do I do?', 'प्रॉपर्टी बिक चुकी है या नक़ली है, क्या करूँ?', 'પ્રોપર્ટી વેચાઈ ગઈ છે કે નકલી છે, શું કરું?', 'Open it and tap "Something wrong here?" at the end. Aangan looks at it. The owner does not learn who said it.', 'उसे खोलें और नीचे "यहाँ कुछ ग़लत है?" दबाएँ। Aangan देखता है। मालिक को पता नहीं चलता कि किसने बताया।', 'તેને ખોલો અને નીચે "અહીં કંઈ ખોટું છે?" દબાવો. Aangan તે જુએ છે. માલિકને ખબર પડતી નથી કે કોણે કહ્યું.', now()),
  ('01992b00-0000-7000-8000-000000000005', 'SELL', ARRAY['CUSTOMER'], 10, 'How do I put up my property?', 'अपनी प्रॉपर्टी कैसे डालूँ?', 'મારી પ્રોપર્ટી કેવી રીતે મૂકું?', 'Home, then Sell or Rent, then "Add my property". Answer the questions and send it. Aangan checks it, then everybody can find it.', 'होम, फिर बेचना या किराया, फिर "अपनी प्रॉपर्टी डालें"। सवालों के जवाब दें और भेजें। Aangan जाँचता है, फिर सब उसे ढूँढ सकते हैं।', 'હોમ, પછી વેચવું કે ભાડું, પછી "મારી પ્રોપર્ટી મૂકો". સવાલોના જવાબ આપો અને મોકલો. Aangan તપાસે છે, પછી બધા તેને શોધી શકે છે.', now()),
  ('01992b00-0000-7000-8000-000000000006', 'SELL', ARRAY['CUSTOMER'], 20, 'How long does it stay up?', 'यह कितने दिन दिखती है?', 'તે કેટલા દિવસ દેખાય?', '60 days. Then one tap renews it. Every 15 days we ask if it is still available. Without an answer it is hidden.', '60 दिन। फिर एक टैप से आगे बढ़ती है। हर 15 दिन पर हम पूछते हैं कि अभी उपलब्ध है या नहीं। जवाब न आए तो छिप जाती है।', '60 દિવસ. પછી એક ટૅપથી આગળ વધે છે. દર 15 દિવસે અમે પૂછીએ છીએ કે હજી ઉપલબ્ધ છે કે નહીં. જવાબ ન આવે તો છુપાઈ જાય છે.', now()),
  ('01992b00-0000-7000-8000-000000000007', 'SELL', ARRAY['CUSTOMER'], 30, 'How do I change the price or say that it is sold?', 'दाम कैसे बदलूँ या बिक गई कैसे बताऊँ?', 'ભાવ કેવી રીતે બદલું કે વેચાઈ ગઈ કેવી રીતે કહું?', 'Open it under "My property". There you change the price or tap "Sold".', '"मेरी प्रॉपर्टी" में उसे खोलें। वहीं दाम बदलें या "बिक गई" दबाएँ।', '"મારી પ્રોપર્ટી" માં તેને ખોલો. ત્યાં જ ભાવ બદલો કે વેચાઈ ગઈ દબાવો.', now()),
  ('01992b00-0000-7000-8000-000000000008', 'SELL', ARRAY['CUSTOMER'], 40, 'How many can I put up for free?', 'मुफ़्त में कितनी डाल सकता हूँ?', 'મફતમાં કેટલી મૂકી શકું?', 'You see your number under "Plan" on Home.', 'आपकी गिनती होम पर "प्लान" में दिखती है।', 'તમારી ગણતરી હોમ પર "પ્લાન" માં દેખાય છે.', now()),
  ('01992b00-0000-7000-8000-000000000009', 'ACCOUNT', ARRAY['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'], 10, 'The code does not come. What now?', 'कोड नहीं आया, क्या करूँ?', 'કોડ આવ્યો નથી, શું કરું?', 'Wait a minute and look in the spam folder of your email. Then tap "Resend".', 'एक मिनट रुकें और ईमेल का स्पैम फ़ोल्डर देखें। फिर दोबारा भेजने का बटन दबाएँ।', 'એક મિનિટ રાહ જુઓ અને ઈમેલનું સ્પામ ફોલ્ડર જુઓ. પછી ફરી મોકલવાનું બટન દબાવો.', now()),
  ('01992b00-0000-7000-8000-000000000010', 'ACCOUNT', ARRAY['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'], 20, 'How do I change my phone number?', 'फ़ोन नंबर कैसे बदलूँ?', 'ફોન નંબર કેવી રીતે બદલું?', 'Menu, Manage account, Phone. Aangan checks the new number. It works once in 90 days.', 'मेन्यू, अकाउंट मैनेज करें, फ़ोन। Aangan नया नंबर जाँचता है। 90 दिन में एक बार बदल सकता है।', 'મેનુ, એકાઉન્ટ મેનેજ કરો, ફોન. Aangan નવો નંબર તપાસે છે. 90 દિવસમાં એક વાર બદલી શકાય.', now()),
  ('01992b00-0000-7000-8000-000000000011', 'ACCOUNT', ARRAY['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'], 30, 'How do I change language, colours or text size?', 'भाषा, रंग या अक्षर का साइज़ कैसे बदलूँ?', 'ભાષા, રંગ કે અક્ષરનું માપ કેવી રીતે બદલું?', 'Menu, Settings.', 'मेन्यू, सेटिंग्स।', 'મેનુ, સેટિંગ્સ.', now()),
  ('01992b00-0000-7000-8000-000000000012', 'MONEY', ARRAY['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'], 10, 'Does Aangan take money for a sale or a rent?', 'क्या Aangan बिक्री या किराए का पैसा लेता है?', 'શું Aangan વેચાણ કે ભાડાના પૈસા લે છે?', 'No. Price, token, deposit and rent are only between you and the other person. Aangan is not responsible for them. Never pay before you have seen the property and its papers.', 'नहीं। दाम, टोकन, डिपॉज़िट और किराया सिर्फ़ आप और सामने वाले के बीच है। Aangan इसके लिए ज़िम्मेदार नहीं है। प्रॉपर्टी और उसके काग़ज़ देखे बिना कभी पैसे न दें।', 'ના. ભાવ, ટોકન, ડિપોઝિટ અને ભાડું ફક્ત તમારી અને સામેની વ્યક્તિ વચ્ચે છે. Aangan તેના માટે જવાબદાર નથી. પ્રોપર્ટી અને તેના કાગળ જોયા વિના ક્યારેય પૈસા ન આપો.', now()),
  ('01992b00-0000-7000-8000-000000000013', 'ACCOUNT', ARRAY['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'], 40, 'When does Aangan answer my problem?', 'मेरी समस्या का जवाब कब आता है?', 'મારી સમસ્યાનો જવાબ ક્યારે આવે?', 'Support works Monday to Saturday, 10:00 AM to 7:00 PM. You read the answer under "My tickets", and it comes by email too.', 'सपोर्ट सोमवार से शनिवार, सुबह 10:00 से शाम 7:00 तक काम करता है। जवाब "मेरे टिकट" में मिलता है, और ईमेल पर भी आता है।', 'સપોર્ટ સોમવારથી શનિવાર, સવારે 10:00 થી સાંજે 7:00 સુધી કામ કરે છે. જવાબ "મારી ટિકિટ" માં મળે છે, અને ઈમેલ પર પણ આવે છે.', now()),
  ('01992b00-0000-7000-8000-000000000014', 'ACCOUNT', ARRAY['BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR'], 50, 'What happens when my free days are over?', 'मुफ़्त दिन ख़त्म होने पर क्या होता है?', 'મફત દિવસો પૂરા થાય ત્યારે શું થાય?', 'You can still log in and everything you added stays safe. Other people do not see your pages until you have a plan.', 'आप लॉगिन कर सकते हैं और आपका डाला हुआ सब सुरक्षित रहता है। प्लान लेने तक दूसरे लोग आपके पेज नहीं देखते।', 'તમે લોગિન કરી શકો છો અને તમે મૂકેલું બધું સલામત રહે છે. પ્લાન લો ત્યાં સુધી બીજા લોકો તમારા પેજ જોતા નથી.', now()),
  ('01992b00-0000-7000-8000-000000000015', 'SELL', ARRAY['BROKER'], 50, 'How do I put up a property of an owner?', 'मालिक की प्रॉपर्टी कैसे डालूँ?', 'માલિકની પ્રોપર્ટી કેવી રીતે મૂકું?', 'Home, "Add property". Say if it is yours or of an owner, answer the questions and send it. Aangan checks it, then everybody can find it.', 'होम, "प्रॉपर्टी डालें"। बताएँ कि यह आपकी है या मालिक की, सवालों के जवाब दें और भेजें। Aangan जाँचता है, फिर सब उसे ढूँढ सकते हैं।', 'હોમ, "પ્રોપર્ટી મૂકો". કહો કે તે તમારી છે કે માલિકની, સવાલોના જવાબ આપો અને મોકલો. Aangan તપાસે છે, પછી બધા તેને શોધી શકે છે.', now()),
  ('01992b00-0000-7000-8000-000000000016', 'PEOPLE', ARRAY['BROKER'], 10, 'Where do I write down my customers?', 'अपने ग्राहक कहाँ लिखूँ?', 'મારા ગ્રાહકો ક્યાં લખું?', 'Menu, Customers. Write what they look for and when you want to call. On that day Home reminds you.', 'मेन्यू, ग्राहक। वे क्या ढूँढ रहे हैं और कब कॉल करना है, लिखें। उस दिन होम आपको याद दिलाता है।', 'મેનુ, ગ્રાહકો. તેઓ શું શોધે છે અને ક્યારે કૉલ કરવો છે તે લખો. તે દિવસે હોમ તમને યાદ કરાવે છે.', now()),
  ('01992b00-0000-7000-8000-000000000017', 'PEOPLE', ARRAY['BROKER'], 20, 'How do I work with another broker?', 'दूसरे ब्रोकर के साथ काम कैसे करूँ?', 'બીજા બ્રોકર સાથે કેવી રીતે કામ કરું?', 'Send him the property or the need of your customer from its page. First you both agree on the share, then he sees everything. Aangan keeps the record.', 'प्रॉपर्टी या अपने ग्राहक की ज़रूरत उसके पेज से भेजें। पहले आप दोनों हिस्से पर सहमत होते हैं, फिर उन्हें सब दिखता है। Aangan रिकॉर्ड रखता है।', 'પ્રોપર્ટી કે તમારા ગ્રાહકની જરૂરિયાત તેના પેજ પરથી મોકલો. પહેલાં તમે બંને ભાગ પર સહમત થાઓ, પછી તેમને બધું દેખાય છે. Aangan રેકોર્ડ રાખે છે.', now()),
  ('01992b00-0000-7000-8000-000000000018', 'PRIVATE', ARRAY['BROKER'], 10, 'Who can read my diary, customers and deals?', 'मेरी डायरी, ग्राहक और डील कौन पढ़ सकता है?', 'મારી ડાયરી, ગ્રાહકો અને ડીલ કોણ વાંચી શકે?', 'Only you. No other broker, no customer and nobody of Aangan support. So never send us a photo of these pages.', 'सिर्फ़ आप। न कोई दूसरा ब्रोकर, न ग्राहक, न Aangan सपोर्ट। इसलिए इन पेज की फ़ोटो हमें कभी न भेजें।', 'ફક્ત તમે. ન બીજો બ્રોકર, ન ગ્રાહક, ન Aangan સપોર્ટ. તેથી આ પેજના ફોટા અમને ક્યારેય ન મોકલો.', now()),
  ('01992b00-0000-7000-8000-000000000019', 'PROJECT', ARRAY['BUILDER', 'DEVELOPER'], 10, 'How does my project come on the website?', 'मेरा प्रोजेक्ट वेबसाइट पर कैसे आता है?', 'મારો પ્રોજેક્ટ વેબસાઇટ પર કેવી રીતે આવે?', 'First write the company under "Company". Then add the project step by step and send it. Aangan checks it, then everybody sees it.', 'पहले "कंपनी" में कंपनी लिखें। फिर प्रोजेक्ट एक-एक कदम डालें और भेजें। Aangan जाँचता है, फिर सब उसे देखते हैं।', 'પહેલાં "કંપની" માં કંપની લખો. પછી પ્રોજેક્ટ એક-એક પગલે મૂકો અને મોકલો. Aangan તપાસે છે, પછી બધા તેને જુએ છે.', now()),
  ('01992b00-0000-7000-8000-000000000020', 'PROJECT', ARRAY['BUILDER', 'DEVELOPER'], 20, 'How do I get the Verified badge?', 'Verified बैज कैसे मिलता है?', 'Verified બેજ કેવી રીતે મળે?', 'Send your RERA number under Manage account. Aangan checks it. Then the badge stands on your company page.', 'अकाउंट मैनेज करें में अपना RERA नंबर भेजें। Aangan उसे जाँचता है। फिर बैज आपकी कंपनी के पेज पर दिखता है।', 'એકાઉન્ટ મેનેજ કરો માં તમારો RERA નંબર મોકલો. Aangan તે તપાસે છે. પછી બેજ તમારી કંપનીના પેજ પર દેખાય છે.', now()),
  ('01992b00-0000-7000-8000-000000000021', 'PEOPLE', ARRAY['BUILDER'], 30, 'How do I give a login to my salesperson?', 'अपने सेल्स वाले को लॉगिन कैसे दूँ?', 'મારા સેલ્સ વાળાને લોગિન કેવી રીતે આપું?', 'Menu, Team. Invite him with his email as Manager or Sales. Sales sees only the live projects and his own customers.', 'मेन्यू, टीम। उनके ईमेल से मैनेजर या सेल्स के रूप में बुलाएँ। सेल्स को सिर्फ़ लाइव प्रोजेक्ट और अपने ग्राहक दिखते हैं।', 'મેનુ, ટીમ. તેમના ઈમેલથી મેનેજર કે સેલ્સ તરીકે બોલાવો. સેલ્સને ફક્ત લાઇવ પ્રોજેક્ટ અને પોતાના ગ્રાહકો દેખાય છે.', now()),
  ('01992b00-0000-7000-8000-000000000022', 'PEOPLE', ARRAY['BUILDER', 'DEVELOPER'], 40, 'How do I give a project to a broker?', 'प्रोजेक्ट ब्रोकर को कैसे दूँ?', 'પ્રોજેક્ટ બ્રોકરને કેવી રીતે આપું?', 'Open the project and choose a broker, or offer it to all brokers. He sees the terms first. When both say yes, it stands under "Agreements".', 'प्रोजेक्ट खोलें और ब्रोकर चुनें, या सब ब्रोकर को दें। उन्हें पहले शर्तें दिखती हैं। दोनों की हाँ पर यह "समझौते" में दिखता है।', 'પ્રોજેક્ટ ખોલો અને બ્રોકર પસંદ કરો, કે બધા બ્રોકરને આપો. તેમને પહેલાં શરતો દેખાય છે. બંનેની હા પછી તે "કરાર" માં દેખાય છે.', now()),
  ('01992b00-0000-7000-8000-000000000023', 'PRIVATE', ARRAY['DEVELOPER'], 20, 'Who can see my land and the money of a project?', 'मेरी ज़मीन और प्रोजेक्ट का पैसा कौन देख सकता है?', 'મારી જમીન અને પ્રોજેક્ટના પૈસા કોણ જોઈ શકે?', 'Only you. No other member and nobody of Aangan support. So never send us a photo of these pages.', 'सिर्फ़ आप। न कोई दूसरा सदस्य, न Aangan सपोर्ट। इसलिए इन पेज की फ़ोटो हमें कभी न भेजें।', 'ફક્ત તમે. ન બીજો સભ્ય, ન Aangan સપોર્ટ. તેથી આ પેજના ફોટા અમને ક્યારેય ન મોકલો.', now()),
  ('01992b00-0000-7000-8000-000000000024', 'SHOP', ARRAY['VENDOR'], 10, 'When do people see my shop on the website?', 'मेरी दुकान वेबसाइट पर कब दिखती है?', 'મારી દુકાન વેબસાઇટ પર ક્યારે દેખાય?', 'As soon as it has a name and you chose your work under "Shop". Photo, hours and areas help people to choose you.', 'जैसे ही "दुकान" में नाम और आपका काम लिखा हो। फ़ोटो, समय और इलाक़े से लोग आपको आसानी से चुनते हैं।', 'જેવું "દુકાન" માં નામ અને તમારું કામ લખ્યું હોય. ફોટો, સમય અને વિસ્તારથી લોકો તમને સહેલાઈથી પસંદ કરે છે.', now()),
  ('01992b00-0000-7000-8000-000000000025', 'SHOP', ARRAY['VENDOR'], 20, 'How do I get the Verified badge for my shop?', 'दुकान के लिए Verified बैज कैसे मिलता है?', 'દુકાન માટે Verified બેજ કેવી રીતે મળે?', 'Write name and address of the shop and tap "Ask for the badge". Aangan checks both. If you change them, ask again.', 'दुकान का नाम और पता लिखें और बैज माँगने का बटन दबाएँ। Aangan दोनों जाँचता है। बदलने पर दोबारा माँगें।', 'દુકાનનું નામ અને સરનામું લખો અને બેજ માગવાનું બટન દબાવો. Aangan બંને તપાસે છે. બદલો તો ફરી માગો.', now()),
  ('01992b00-0000-7000-8000-000000000026', 'SHOP', ARRAY['VENDOR'], 30, 'Why do my stars not show?', 'मेरे स्टार क्यों नहीं दिखते?', 'મારા સ્ટાર કેમ દેખાતા નથી?', 'Stars show when 3 customers have given them. A customer who asked you gives them on the page of the enquiry.', '3 ग्राहक स्टार दे दें तब दिखते हैं। जिस ग्राहक ने आपसे पूछा, वह पूछताछ के पेज पर स्टार देता है।', '3 ગ્રાહકો સ્ટાર આપે ત્યારે દેખાય છે. જે ગ્રાહકે તમને પૂછ્યું તે પૂછપરછના પેજ પર સ્ટાર આપે છે.', now());

REVOKE EXECUTE ON FUNCTION tickets_guard() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON tickets, ticket_messages, ticket_files, help_articles FROM anon, authenticated;
    REVOKE ALL ON SEQUENCE ticket_numbers FROM anon, authenticated;
    REVOKE ALL ON FUNCTION tickets_guard() FROM anon, authenticated;
  END IF;
END
$$;
