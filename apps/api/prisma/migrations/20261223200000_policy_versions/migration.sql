-- Terms & Conditions / Privacy Policy that Super Admin changes himself (owner, 23 Dec 2026; Phase 2.2a). Plain SQL: runs
-- the same on Supabase and plain PostgreSQL. Two new tables, so the running old version keeps working during the deploy.

-- Every published version, for ever (append-only like the consent record, which keeps `version`).
CREATE TABLE "policy_versions" (
    "id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "version" TEXT NOT NULL,
    "texts" JSONB NOT NULL,
    "published_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_by" UUID,

    CONSTRAINT "policy_versions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "policy_versions_number_key" ON "policy_versions"("number");
CREATE UNIQUE INDEX "policy_versions_version_key" ON "policy_versions"("version");

-- The one draft; members never see it.
CREATE TABLE "policy_drafts" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "rev" INTEGER NOT NULL,
    "texts" JSONB NOT NULL,
    "saved_at" TIMESTAMPTZ(3) NOT NULL,
    "saved_by" UUID,

    CONSTRAINT "policy_drafts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "policy_drafts_only_one" CHECK ("id" = 1)
);

-- Version 2, the text that was live until now, exactly as members saw and agreed to it (consents.version '2026-12-12').
INSERT INTO policy_versions (id, number, version, published_at, texts) VALUES (
  '019b1000-0000-7000-8000-000000000002', 2, '2026-12-12', '2026-12-12T06:30:00Z',
  $json$
{
 "terms": [
  {
   "en": {
    "heading": "About Aangan",
    "points": [
     "Aangan is an online platform where people can list, find, buy, sell and rent property, and find brokers, builders, developers and vendors.",
     "Aangan only connects people. Aangan is not a party to any deal between users, unless written otherwise."
    ]
   },
   "hi": {
    "heading": "आंगन के बारे में",
    "points": [
     "आंगन एक ऑनलाइन प्लेटफ़ॉर्म है जहाँ लोग प्रॉपर्टी डाल, खोज, खरीद, बेच और किराए पर ले-दे सकते हैं, और ब्रोकर, बिल्डर, डेवलपर व वेंडर ढूँढ सकते हैं।",
     "आंगन सिर्फ़ लोगों को जोड़ता है। जब तक लिखित में अलग न कहा हो, आंगन उपयोगकर्ताओं के बीच किसी भी सौदे का पक्ष नहीं है।"
    ]
   },
   "gu": {
    "heading": "આંગણ વિશે",
    "points": [
     "આંગણ એક ઓનલાઇન પ્લેટફોર્મ છે જ્યાં લોકો પ્રોપર્ટી મૂકી, શોધી, ખરીદી, વેચી અને ભાડે લઈ-આપી શકે છે, અને બ્રોકર, બિલ્ડર, ડેવલપર અને વેન્ડર શોધી શકે છે.",
     "આંગણ ફક્ત લોકોને જોડે છે. લેખિતમાં અલગ ન જણાવ્યું હોય ત્યાં સુધી, આંગણ વપરાશકર્તાઓ વચ્ચેના કોઈપણ સોદાનો પક્ષકાર નથી."
    ]
   }
  },
  {
   "en": {
    "heading": "Who can use Aangan",
    "points": [
     "You must be 18 years or older and able to make a legal contract in India.",
     "One account has one role (customer, broker, builder, developer or vendor). You choose it once when you sign up, and it cannot be changed later."
    ]
   },
   "hi": {
    "heading": "आंगन कौन इस्तेमाल कर सकता है",
    "points": [
     "आपकी उम्र 18 वर्ष या उससे अधिक होनी चाहिए और आप भारत में कानूनी अनुबंध करने योग्य होने चाहिए।",
     "एक खाते की एक ही भूमिका होती है (ग्राहक, ब्रोकर, बिल्डर, डेवलपर या वेंडर)। साइन अप के समय आप इसे एक बार चुनते हैं और बाद में बदला नहीं जा सकता।"
    ]
   },
   "gu": {
    "heading": "આંગણ કોણ વાપરી શકે",
    "points": [
     "તમારી ઉંમર 18 વર્ષ કે તેથી વધુ હોવી જોઈએ અને તમે ભારતમાં કાનૂની કરાર કરવા સક્ષમ હોવા જોઈએ.",
     "એક એકાઉન્ટની એક જ ભૂમિકા હોય છે (ગ્રાહક, બ્રોકર, બિલ્ડર, ડેવલપર અથવા વેન્ડર). સાઇન અપ વખતે તમે તેને એક વાર પસંદ કરો છો અને પછી બદલી શકાતી નથી."
    ]
   }
  },
  {
   "en": {
    "heading": "Your account",
    "points": [
     "Give true and complete details, and keep them up to date.",
     "Keep your login safe. You are responsible for all activity on your account.",
     "We verify your email with an OTP."
    ]
   },
   "hi": {
    "heading": "आपका खाता",
    "points": [
     "सही और पूरी जानकारी दें और उसे अपडेट रखें।",
     "अपना लॉगिन सुरक्षित रखें। आपके खाते की हर गतिविधि की ज़िम्मेदारी आपकी है।",
     "हम OTP से आपका ईमेल वेरिफ़ाई करते हैं।"
    ]
   },
   "gu": {
    "heading": "તમારું એકાઉન્ટ",
    "points": [
     "સાચી અને પૂરી માહિતી આપો અને તેને અપડેટ રાખો.",
     "તમારું લોગિન સુરક્ષિત રાખો. તમારા એકાઉન્ટ પરની દરેક પ્રવૃત્તિની જવાબદારી તમારી છે.",
     "અમે OTP થી તમારો ઇમેઇલ વેરિફાય કરીએ છીએ."
    ]
   }
  },
  {
   "en": {
    "heading": "Listings and content",
    "points": [
     "Post only property that you own or are allowed to sell or rent.",
     "Use real photos, correct details and the correct price.",
     "Show the RERA registration number wherever the law requires it.",
     "Do not put phone numbers or links in the description.",
     "Listings expire after their validity period unless you renew them.",
     "We may check, hide or remove any listing that breaks these terms."
    ]
   },
   "hi": {
    "heading": "लिस्टिंग और सामग्री",
    "points": [
     "सिर्फ़ वही प्रॉपर्टी डालें जिसके आप मालिक हैं या जिसे बेचने/किराए पर देने की आपको अनुमति है।",
     "असली फ़ोटो, सही जानकारी और सही कीमत डालें।",
     "जहाँ कानून ज़रूरी करे, वहाँ RERA रजिस्ट्रेशन नंबर दिखाएँ।",
     "विवरण में फ़ोन नंबर या लिंक न डालें।",
     "रिन्यू न करने पर लिस्टिंग अपनी वैधता अवधि के बाद खत्म हो जाती है।",
     "इन शर्तों को तोड़ने वाली किसी भी लिस्टिंग को हम जाँच, छिपा या हटा सकते हैं।"
    ]
   },
   "gu": {
    "heading": "લિસ્ટિંગ અને સામગ્રી",
    "points": [
     "ફક્ત એ જ પ્રોપર્ટી મૂકો જેના તમે માલિક છો અથવા જેને વેચવા/ભાડે આપવાની તમને મંજૂરી છે.",
     "સાચા ફોટા, સાચી વિગતો અને સાચી કિંમત મૂકો.",
     "જ્યાં કાયદો જરૂરી બનાવે ત્યાં RERA રજિસ્ટ્રેશન નંબર બતાવો.",
     "વર્ણનમાં ફોન નંબર કે લિંક ન મૂકો.",
     "રિન્યૂ ન કરો તો લિસ્ટિંગ તેની માન્યતા અવધિ પછી પૂરી થઈ જાય છે.",
     "આ શરતો તોડતી કોઈપણ લિસ્ટિંગ અમે તપાસી, છુપાવી કે દૂર કરી શકીએ છીએ."
    ]
   }
  },
  {
   "en": {
    "heading": "Things you must not do",
    "points": [
     "Post fake, duplicate or misleading listings.",
     "Send spam, or harass or cheat other users.",
     "Copy data from Aangan with bots or scrapers.",
     "Use other people’s contact details for anything other than the property inquiry."
    ]
   },
   "hi": {
    "heading": "जो काम आपको नहीं करने हैं",
    "points": [
     "नकली, डुप्लीकेट या भ्रामक लिस्टिंग डालना।",
     "स्पैम भेजना या दूसरे उपयोगकर्ताओं को परेशान करना या धोखा देना।",
     "बॉट या स्क्रैपर से आंगन का डेटा कॉपी करना।",
     "दूसरों की संपर्क जानकारी का प्रॉपर्टी पूछताछ के अलावा किसी और काम में उपयोग करना।"
    ]
   },
   "gu": {
    "heading": "તમારે ન કરવાના કામ",
    "points": [
     "નકલી, ડુપ્લિકેટ કે ભ્રામક લિસ્ટિંગ મૂકવી.",
     "સ્પામ મોકલવો અથવા બીજા વપરાશકર્તાઓને હેરાન કરવા કે છેતરવા.",
     "બૉટ કે સ્ક્રેપરથી આંગણનો ડેટા કૉપી કરવો.",
     "બીજાની સંપર્ક માહિતીનો પ્રોપર્ટી પૂછપરછ સિવાય બીજા કોઈ કામમાં ઉપયોગ કરવો."
    ]
   }
  },
  {
   "en": {
    "heading": "Deals between users",
    "points": [
     "Check documents, title, approvals and RERA details yourself, and visit the property before you pay.",
     "Payments for property are made directly between users. Aangan is not responsible for any loss from a deal between users."
    ]
   },
   "hi": {
    "heading": "उपयोगकर्ताओं के बीच सौदे",
    "points": [
     "पैसे देने से पहले दस्तावेज़, मालिकाना हक, मंज़ूरियाँ और RERA जानकारी खुद जाँचें और प्रॉपर्टी देखने जाएँ।",
     "प्रॉपर्टी का भुगतान सीधे उपयोगकर्ताओं के बीच होता है। उपयोगकर्ताओं के बीच सौदे से हुए किसी नुकसान के लिए आंगन ज़िम्मेदार नहीं है।"
    ]
   },
   "gu": {
    "heading": "વપરાશકર્તાઓ વચ્ચેના સોદા",
    "points": [
     "પૈસા આપતા પહેલાં દસ્તાવેજો, માલિકી હક, મંજૂરીઓ અને RERA વિગતો જાતે તપાસો અને પ્રોપર્ટી જોવા જાઓ.",
     "પ્રોપર્ટીની ચુકવણી સીધી વપરાશકર્તાઓ વચ્ચે થાય છે. વપરાશકર્તાઓ વચ્ચેના સોદાથી થયેલા કોઈપણ નુકસાન માટે આંગણ જવાબદાર નથી."
    ]
   }
  },
  {
   "en": {
    "heading": "Agreements between users",
    "points": [
     "When you share a property, project, customer or work with another member (broker to broker, builder to broker, owner to broker, builder to vendor), Aangan first creates an agreement.",
     "The property is shared only after both sides accept the same agreement. Until then, nothing is shared.",
     "Each accepted agreement is saved with both names, all terms and the time each side accepted. A copy goes to both of you and, as proof, to Aangan’s Super Admin. No one can change it later.",
     "Commission, brokerage, token, rent, deposit and all other money in an agreement are settled directly between the two members. Aangan is not responsible for any payment, loss or dispute between them. If asked, Aangan can only show the agreement record.",
     "Aangan charges only for its own services: subscription plans, featured listings, promotion, banners and events."
    ]
   },
   "hi": {
    "heading": "उपयोगकर्ताओं के बीच एग्रीमेंट",
    "points": [
     "जब आप किसी दूसरे सदस्य के साथ प्रॉपर्टी, प्रोजेक्ट, ग्राहक या काम शेयर करते हैं (ब्रोकर से ब्रोकर, बिल्डर से ब्रोकर, मालिक से ब्रोकर, बिल्डर से वेंडर), तो आंगन पहले एक एग्रीमेंट बनाता है।",
     "दोनों तरफ़ से एक ही एग्रीमेंट स्वीकार होने के बाद ही प्रॉपर्टी शेयर होती है। तब तक कुछ भी शेयर नहीं होता।",
     "हर स्वीकार हुआ एग्रीमेंट दोनों के नाम, सारी शर्तें और दोनों ने कब स्वीकार किया, इसके साथ सेव होता है। इसकी कॉपी आप दोनों को और सबूत के तौर पर आंगन के सुपर एडमिन को जाती है। बाद में इसे कोई नहीं बदल सकता।",
     "एग्रीमेंट में कमीशन, ब्रोकरेज, टोकन, किराया, डिपॉज़िट और बाकी सारे पैसों का लेन-देन दोनों सदस्यों के बीच सीधे होता है। उनके बीच किसी भी भुगतान, नुकसान या विवाद के लिए आंगन ज़िम्मेदार नहीं है। पूछे जाने पर आंगन सिर्फ़ एग्रीमेंट का रिकॉर्ड दिखा सकता है।",
     "आंगन सिर्फ़ अपनी सेवाओं के पैसे लेता है: सब्सक्रिप्शन प्लान, फ़ीचर्ड लिस्टिंग, प्रमोशन, बैनर और इवेंट।"
    ]
   },
   "gu": {
    "heading": "વપરાશકર્તાઓ વચ્ચેના એગ્રીમેન્ટ",
    "points": [
     "જ્યારે તમે બીજા સભ્ય સાથે પ્રોપર્ટી, પ્રોજેક્ટ, ગ્રાહક કે કામ શેર કરો છો (બ્રોકરથી બ્રોકર, બિલ્ડરથી બ્રોકર, માલિકથી બ્રોકર, બિલ્ડરથી વેન્ડર), ત્યારે આંગણ પહેલાં એક એગ્રીમેન્ટ બનાવે છે.",
     "બંને તરફથી એક જ એગ્રીમેન્ટ સ્વીકારાય પછી જ પ્રોપર્ટી શેર થાય છે. ત્યાં સુધી કંઈ શેર થતું નથી.",
     "દરેક સ્વીકારાયેલો એગ્રીમેન્ટ બંનેનાં નામ, બધી શરતો અને બંનેએ ક્યારે સ્વીકાર્યો તેની સાથે સેવ થાય છે. તેની નકલ તમને બંનેને અને પુરાવા તરીકે આંગણના સુપર એડમિનને જાય છે. પછી તેને કોઈ બદલી શકતું નથી.",
     "એગ્રીમેન્ટમાં કમિશન, દલાલી, ટોકન, ભાડું, ડિપોઝિટ અને બાકીના બધા પૈસાની લેવડ-દેવડ બંને સભ્યો વચ્ચે સીધી થાય છે. તેમની વચ્ચેની કોઈ પણ ચુકવણી, નુકસાન કે ઝઘડા માટે આંગણ જવાબદાર નથી. પૂછવામાં આવે તો આંગણ ફક્ત એગ્રીમેન્ટનો રેકોર્ડ બતાવી શકે છે.",
     "આંગણ ફક્ત પોતાની સેવાઓના પૈસા લે છે: સબ્સ્ક્રિપ્શન પ્લાન, ફીચર્ડ લિસ્ટિંગ, પ્રમોશન, બેનર અને ઇવેન્ટ."
    ]
   }
  },
  {
   "en": {
    "heading": "Plans and payments",
    "points": [
     "Some features need a paid plan. The price and validity are shown before you pay.",
     "Refunds follow our Refund Policy: [LINK]."
    ]
   },
   "hi": {
    "heading": "प्लान और भुगतान",
    "points": [
     "कुछ सुविधाओं के लिए पेड प्लान ज़रूरी है। भुगतान से पहले कीमत और वैधता दिखाई जाती है।",
     "रिफ़ंड हमारी रिफ़ंड नीति के अनुसार होगा: [लिंक]।"
    ]
   },
   "gu": {
    "heading": "પ્લાન અને ચુકવણી",
    "points": [
     "અમુક સુવિધાઓ માટે પેઇડ પ્લાન જરૂરી છે. ચુકવણી પહેલાં કિંમત અને માન્યતા બતાવવામાં આવે છે.",
     "રિફંડ અમારી રિફંડ નીતિ મુજબ થશે: [લિંક]."
    ]
   }
  },
  {
   "en": {
    "heading": "Your content",
    "points": [
     "You keep ownership of the photos, videos and text you upload.",
     "You allow Aangan to show, resize, compress and watermark them on Aangan to run the service."
    ]
   },
   "hi": {
    "heading": "आपकी सामग्री",
    "points": [
     "आपके डाले गए फ़ोटो, वीडियो और टेक्स्ट के मालिक आप ही रहते हैं।",
     "सेवा चलाने के लिए आप आंगन को इन्हें आंगन पर दिखाने, छोटा-बड़ा करने, कंप्रेस करने और वॉटरमार्क लगाने की अनुमति देते हैं।"
    ]
   },
   "gu": {
    "heading": "તમારી સામગ્રી",
    "points": [
     "તમે મૂકેલા ફોટા, વીડિયો અને લખાણના માલિક તમે જ રહો છો.",
     "સેવા ચલાવવા માટે તમે આંગણને તેને આંગણ પર બતાવવા, નાના-મોટા કરવા, કૉમ્પ્રેસ કરવા અને વૉટરમાર્ક લગાવવાની મંજૂરી આપો છો."
    ]
   }
  },
  {
   "en": {
    "heading": "Blocking an account",
    "points": [
     "We may suspend or block an account that breaks these terms or the law.",
     "You can ask us to delete your account at any time."
    ]
   },
   "hi": {
    "heading": "खाता बंद करना",
    "points": [
     "इन शर्तों या कानून को तोड़ने वाले खाते को हम निलंबित या बंद कर सकते हैं।",
     "आप किसी भी समय अपना खाता हटाने का अनुरोध कर सकते हैं।"
    ]
   },
   "gu": {
    "heading": "એકાઉન્ટ બંધ કરવું",
    "points": [
     "આ શરતો કે કાયદો તોડનાર એકાઉન્ટને અમે સસ્પેન્ડ કે બંધ કરી શકીએ છીએ.",
     "તમે કોઈપણ સમયે તમારું એકાઉન્ટ ડિલીટ કરવાની વિનંતી કરી શકો છો."
    ]
   }
  },
  {
   "en": {
    "heading": "Limits of our responsibility",
    "points": [
     "Aangan is provided “as is”. We do not promise that every listing is correct or that the service will never stop.",
     "To the extent the law allows, Aangan is not liable for indirect losses."
    ]
   },
   "hi": {
    "heading": "हमारी ज़िम्मेदारी की सीमा",
    "points": [
     "आंगन “जैसा है” के आधार पर दिया जाता है। हम यह वादा नहीं करते कि हर लिस्टिंग सही होगी या सेवा कभी नहीं रुकेगी।",
     "कानून जितनी अनुमति देता है, उस हद तक आंगन अप्रत्यक्ष नुकसान के लिए ज़िम्मेदार नहीं है।"
    ]
   },
   "gu": {
    "heading": "અમારી જવાબદારીની મર્યાદા",
    "points": [
     "આંગણ “જેવું છે તેવું” આપવામાં આવે છે. અમે વચન આપતા નથી કે દરેક લિસ્ટિંગ સાચી હશે કે સેવા ક્યારેય નહીં અટકે.",
     "કાયદો મંજૂરી આપે ત્યાં સુધી, આંગણ પરોક્ષ નુકસાન માટે જવાબદાર નથી."
    ]
   }
  },
  {
   "en": {
    "heading": "Law and disputes",
    "points": [
     "These terms follow the laws of India. Courts in Junagadh, Gujarat will handle disputes."
    ]
   },
   "hi": {
    "heading": "कानून और विवाद",
    "points": [
     "ये शर्तें भारत के कानूनों के अनुसार हैं। विवादों का निपटारा [शहर], गुजरात की अदालतें करेंगी।"
    ]
   },
   "gu": {
    "heading": "કાયદો અને વિવાદ",
    "points": [
     "આ શરતો ભારતના કાયદા મુજબ છે. વિવાદોનો નિકાલ [શહેર], ગુજરાતની અદાલતો કરશે."
    ]
   }
  },
  {
   "en": {
    "heading": "Contact and changes",
    "points": [
     "For questions or complaints, write to [EMAIL].",
     "We may update these terms and will tell you in the app."
    ]
   },
   "hi": {
    "heading": "संपर्क और बदलाव",
    "points": [
     "सवाल या शिकायत के लिए [ईमेल] पर लिखें।",
     "हम इन शर्तों को अपडेट कर सकते हैं और ऐप में आपको बताएँगे।"
    ]
   },
   "gu": {
    "heading": "સંપર્ક અને ફેરફાર",
    "points": [
     "પ્રશ્નો કે ફરિયાદ માટે [ઇમેઇલ] પર લખો.",
     "અમે આ શરતો અપડેટ કરી શકીએ છીએ અને ઍપમાં તમને જણાવીશું."
    ]
   }
  }
 ],
 "privacy": [
  {
   "en": {
    "heading": "Who we are",
    "points": [
     "Aangan ([COMPANY LEGAL NAME], [ADDRESS]) runs this website and app. Under India’s Digital Personal Data Protection Act, 2023 (DPDP Act), we are the Data Fiduciary for your personal data.",
     "Website and app: [WEBSITE LINK]"
    ]
   },
   "hi": {
    "heading": "हम कौन हैं",
    "points": [
     "आंगन ([कंपनी का कानूनी नाम], [पता]) यह वेबसाइट और ऐप चलाता है। भारत के डिजिटल व्यक्तिगत डेटा संरक्षण अधिनियम, 2023 (DPDP अधिनियम) के तहत हम आपके व्यक्तिगत डेटा के डेटा फिड्यूशियरी हैं।",
     "वेबसाइट और ऐप: [वेबसाइट लिंक]"
    ]
   },
   "gu": {
    "heading": "અમે કોણ છીએ",
    "points": [
     "આંગણ ([કંપનીનું કાનૂની નામ], [સરનામું]) આ વેબસાઇટ અને ઍપ ચલાવે છે. ભારતના ડિજિટલ પર્સનલ ડેટા પ્રોટેક્શન અધિનિયમ, 2023 (DPDP અધિનિયમ) હેઠળ અમે તમારા વ્યક્તિગત ડેટાના ડેટા ફિડ્યુશિયરી છીએ.",
     "વેબસાઇટ અને ઍપ: [વેબસાઇટ લિંક]"
    ]
   }
  },
  {
   "en": {
    "heading": "Personal data we collect",
    "points": [
     "Name, email address, phone number (for calls and WhatsApp) and city.",
     "Your role on Aangan (customer, broker, builder, developer or vendor) and the business details you add.",
     "Property details, photos, videos, price and map location that you upload.",
     "Inquiries, leads, notes and support tickets you create on Aangan.",
     "Device, app version and error details, only when you send a problem report.",
     "Your location, only if you allow it for “Near me” search."
    ]
   },
   "hi": {
    "heading": "हम कौन सा व्यक्तिगत डेटा लेते हैं",
    "points": [
     "नाम, ईमेल पता, फ़ोन नंबर (कॉल और WhatsApp के लिए) और शहर।",
     "आंगन पर आपकी भूमिका (ग्राहक, ब्रोकर, बिल्डर, डेवलपर या वेंडर) और आपके डाले गए व्यापार की जानकारी।",
     "आपके डाले गए प्रॉपर्टी विवरण, फ़ोटो, वीडियो, कीमत और नक्शे की लोकेशन।",
     "आंगन पर आपकी बनाई पूछताछ, लीड, नोट्स और सपोर्ट टिकट।",
     "डिवाइस, ऐप वर्ज़न और एरर की जानकारी, सिर्फ़ तब जब आप समस्या की रिपोर्ट भेजें।",
     "आपकी लोकेशन, सिर्फ़ तब जब आप “पास में” खोज के लिए अनुमति दें।"
    ]
   },
   "gu": {
    "heading": "અમે કયો વ્યક્તિગત ડેટા લઈએ છીએ",
    "points": [
     "નામ, ઇમેઇલ સરનામું, ફોન નંબર (કૉલ અને WhatsApp માટે) અને શહેર.",
     "આંગણ પર તમારી ભૂમિકા (ગ્રાહક, બ્રોકર, બિલ્ડર, ડેવલપર અથવા વેન્ડર) અને તમે ઉમેરેલી વ્યવસાયની માહિતી.",
     "તમે મૂકેલી પ્રોપર્ટીની વિગતો, ફોટા, વીડિયો, કિંમત અને નકશાનું લોકેશન.",
     "આંગણ પર તમે બનાવેલી પૂછપરછ, લીડ, નોંધો અને સપોર્ટ ટિકિટ.",
     "ડિવાઇસ, ઍપ વર્ઝન અને એરરની માહિતી, ફક્ત ત્યારે જ્યારે તમે સમસ્યાનો રિપોર્ટ મોકલો.",
     "તમારું લોકેશન, ફક્ત ત્યારે જ્યારે તમે “નજીકમાં” શોધ માટે મંજૂરી આપો."
    ]
   }
  },
  {
   "en": {
    "heading": "Why we use it",
    "points": [
     "To create your account and verify your email with an OTP.",
     "To show your listings and profile to people looking for property.",
     "To connect buyers, sellers and renters with you by call or WhatsApp.",
     "To send the alerts you choose, such as new leads and listing expiry.",
     "To give support and fix problems you report.",
     "To stop fake listings, spam and fraud, and to follow the law."
    ]
   },
   "hi": {
    "heading": "हम इसका उपयोग क्यों करते हैं",
    "points": [
     "आपका खाता बनाने और OTP से आपका ईमेल वेरिफ़ाई करने के लिए।",
     "प्रॉपर्टी खोजने वालों को आपकी लिस्टिंग और प्रोफ़ाइल दिखाने के लिए।",
     "खरीदार, विक्रेता और किराएदार को कॉल या WhatsApp से आपसे जोड़ने के लिए।",
     "आपकी चुनी हुई सूचनाएँ भेजने के लिए, जैसे नई लीड और लिस्टिंग की समय-सीमा।",
     "सपोर्ट देने और आपकी बताई समस्याएँ ठीक करने के लिए।",
     "नकली लिस्टिंग, स्पैम और धोखाधड़ी रोकने और कानून का पालन करने के लिए।"
    ]
   },
   "gu": {
    "heading": "અમે તેનો ઉપયોગ શા માટે કરીએ છીએ",
    "points": [
     "તમારું એકાઉન્ટ બનાવવા અને OTP થી તમારો ઇમેઇલ વેરિફાય કરવા માટે.",
     "પ્રોપર્ટી શોધનારને તમારી લિસ્ટિંગ અને પ્રોફાઇલ બતાવવા માટે.",
     "ખરીદનાર, વેચનાર અને ભાડૂતને કૉલ કે WhatsApp દ્વારા તમારી સાથે જોડવા માટે.",
     "તમે પસંદ કરેલી સૂચનાઓ મોકલવા માટે, જેમ કે નવી લીડ અને લિસ્ટિંગની મુદત.",
     "સપોર્ટ આપવા અને તમે જણાવેલી સમસ્યાઓ ઠીક કરવા માટે.",
     "નકલી લિસ્ટિંગ, સ્પામ અને છેતરપિંડી રોકવા અને કાયદાનું પાલન કરવા માટે."
    ]
   }
  },
  {
   "en": {
    "heading": "Who can see or receive it",
    "points": [
     "Other users see only what you publish, such as your listing and business profile. Your phone number stays hidden until an inquiry is confirmed.",
     "Service providers who host the app, send OTPs and send notifications, only to do this work for us.",
     "Government bodies, only when the law requires it.",
     "We never sell your personal data."
    ]
   },
   "hi": {
    "heading": "इसे कौन देख या पा सकता है",
    "points": [
     "दूसरे उपयोगकर्ता सिर्फ़ वही देखते हैं जो आप प्रकाशित करते हैं, जैसे आपकी लिस्टिंग और व्यापार प्रोफ़ाइल। पूछताछ पक्की होने तक आपका फ़ोन नंबर छिपा रहता है।",
     "सेवा प्रदाता जो ऐप होस्ट करते हैं, OTP और सूचनाएँ भेजते हैं, सिर्फ़ हमारे लिए यह काम करने के लिए।",
     "सरकारी संस्थाएँ, सिर्फ़ तब जब कानून ज़रूरी करे।",
     "हम आपका व्यक्तिगत डेटा कभी नहीं बेचते।"
    ]
   },
   "gu": {
    "heading": "તેને કોણ જોઈ કે મેળવી શકે",
    "points": [
     "બીજા વપરાશકર્તાઓ ફક્ત એ જ જુએ છે જે તમે પ્રકાશિત કરો છો, જેમ કે તમારી લિસ્ટિંગ અને વ્યવસાય પ્રોફાઇલ. પૂછપરછ પાકી થાય ત્યાં સુધી તમારો ફોન નંબર છુપાયેલો રહે છે.",
     "સેવા પ્રદાતાઓ જે ઍપ હોસ્ટ કરે છે, OTP અને સૂચનાઓ મોકલે છે, ફક્ત અમારા માટે આ કામ કરવા માટે.",
     "સરકારી સંસ્થાઓ, ફક્ત ત્યારે જ્યારે કાયદો જરૂરી બનાવે.",
     "અમે તમારો વ્યક્તિગત ડેટા ક્યારેય વેચતા નથી."
    ]
   }
  },
  {
   "en": {
    "heading": "How long we keep it",
    "points": [
     "We keep your data while your account is active.",
     "Listings are removed when they expire or when you delete them.",
     "When you delete your account, we erase your personal data within [__ days], unless a law requires us to keep some records."
    ]
   },
   "hi": {
    "heading": "हम इसे कब तक रखते हैं",
    "points": [
     "जब तक आपका खाता चालू है, हम आपका डेटा रखते हैं।",
     "लिस्टिंग की समय-सीमा खत्म होने या आपके हटाने पर लिस्टिंग हटा दी जाती है।",
     "खाता हटाने पर हम [__ दिन] के अंदर आपका व्यक्तिगत डेटा मिटा देते हैं, जब तक कि कोई कानून कुछ रिकॉर्ड रखना ज़रूरी न करे।"
    ]
   },
   "gu": {
    "heading": "અમે તેને ક્યાં સુધી રાખીએ છીએ",
    "points": [
     "તમારું એકાઉન્ટ ચાલુ હોય ત્યાં સુધી અમે તમારો ડેટા રાખીએ છીએ.",
     "લિસ્ટિંગની મુદત પૂરી થાય અથવા તમે તેને દૂર કરો ત્યારે લિસ્ટિંગ દૂર થાય છે.",
     "એકાઉન્ટ ડિલીટ કરવા પર અમે [__ દિવસ]માં તમારો વ્યક્તિગત ડેટા ભૂંસી નાખીએ છીએ, સિવાય કે કોઈ કાયદો અમુક રેકોર્ડ રાખવાનું જરૂરી બનાવે."
    ]
   }
  },
  {
   "en": {
    "heading": "Your rights",
    "points": [
     "Get a summary of your personal data and how we use it.",
     "Correct or update your details.",
     "Erase your data by deleting your account.",
     "Withdraw your consent at any time. It is as easy as giving it. After you withdraw, we stop using your data and some features may stop working.",
     "Nominate a person to use these rights for you if you die or cannot act."
    ]
   },
   "hi": {
    "heading": "आपके अधिकार",
    "points": [
     "अपने व्यक्तिगत डेटा और उसके उपयोग का सारांश पाना।",
     "अपनी जानकारी सुधारना या अपडेट करना।",
     "खाता हटाकर अपना डेटा मिटवाना।",
     "किसी भी समय अपनी सहमति वापस लेना। यह सहमति देने जितना ही आसान है। वापस लेने के बाद हम आपके डेटा का उपयोग बंद कर देते हैं और कुछ सुविधाएँ काम करना बंद कर सकती हैं।",
     "आपकी मृत्यु या असमर्थता की स्थिति में आपके लिए ये अधिकार इस्तेमाल करने हेतु किसी व्यक्ति को नामित करना।"
    ]
   },
   "gu": {
    "heading": "તમારા અધિકારો",
    "points": [
     "તમારા વ્યક્તિગત ડેટા અને તેના ઉપયોગનો સારાંશ મેળવવો.",
     "તમારી માહિતી સુધારવી કે અપડેટ કરવી.",
     "એકાઉન્ટ ડિલીટ કરીને તમારો ડેટા ભૂંસાવવો.",
     "કોઈપણ સમયે તમારી સંમતિ પાછી ખેંચવી. આ સંમતિ આપવા જેટલું જ સરળ છે. પાછી ખેંચ્યા પછી અમે તમારા ડેટાનો ઉપયોગ બંધ કરીએ છીએ અને અમુક સુવિધાઓ કામ કરવાનું બંધ કરી શકે છે.",
     "તમારા મૃત્યુ કે અસમર્થતાની સ્થિતિમાં તમારા માટે આ અધિકારો વાપરવા કોઈ વ્યક્તિને નોમિનેટ કરવી."
    ]
   }
  },
  {
   "en": {
    "heading": "How to use your rights or complain",
    "points": [
     "In the app: Profile › Privacy and data.",
     "Grievance Officer: [NAME], [EMAIL], [PHONE].",
     "We will reply within the time set by the DPDP Rules.",
     "If you are not happy with our reply, you can complain to the Data Protection Board of India."
    ]
   },
   "hi": {
    "heading": "अधिकार कैसे इस्तेमाल करें या शिकायत करें",
    "points": [
     "ऐप में: प्रोफ़ाइल › गोपनीयता और डेटा।",
     "शिकायत अधिकारी: [नाम], [ईमेल], [फ़ोन]।",
     "हम DPDP नियमों में तय समय के अंदर जवाब देंगे।",
     "अगर आप हमारे जवाब से संतुष्ट नहीं हैं, तो आप भारतीय डेटा संरक्षण बोर्ड में शिकायत कर सकते हैं।"
    ]
   },
   "gu": {
    "heading": "અધિકારો કેવી રીતે વાપરવા કે ફરિયાદ કરવી",
    "points": [
     "ઍપમાં: પ્રોફાઇલ › ગોપનીયતા અને ડેટા.",
     "ફરિયાદ અધિકારી: [નામ], [ઇમેઇલ], [ફોન].",
     "અમે DPDP નિયમોમાં નક્કી કરેલા સમયમાં જવાબ આપીશું.",
     "જો તમે અમારા જવાબથી સંતુષ્ટ ન હો, તો તમે ભારતના ડેટા પ્રોટેક્શન બોર્ડમાં ફરિયાદ કરી શકો છો."
    ]
   }
  },
  {
   "en": {
    "heading": "Keeping your data safe",
    "points": [
     "We use encryption, access controls and regular checks to protect your data.",
     "If a data breach happens, we will tell you and the Data Protection Board as the law requires."
    ]
   },
   "hi": {
    "heading": "आपके डेटा की सुरक्षा",
    "points": [
     "आपके डेटा को सुरक्षित रखने के लिए हम एन्क्रिप्शन, एक्सेस कंट्रोल और नियमित जाँच का उपयोग करते हैं।",
     "अगर डेटा उल्लंघन होता है, तो कानून के अनुसार हम आपको और डेटा संरक्षण बोर्ड को सूचित करेंगे।"
    ]
   },
   "gu": {
    "heading": "તમારા ડેટાની સુરક્ષા",
    "points": [
     "તમારા ડેટાને સુરક્ષિત રાખવા અમે એન્ક્રિપ્શન, ઍક્સેસ કંટ્રોલ અને નિયમિત તપાસનો ઉપયોગ કરીએ છીએ.",
     "જો ડેટા ભંગ થાય, તો કાયદા મુજબ અમે તમને અને ડેટા પ્રોટેક્શન બોર્ડને જાણ કરીશું."
    ]
   }
  },
  {
   "en": {
    "heading": "Children",
    "points": [
     "Aangan is only for people aged 18 or above. We do not knowingly collect data of children."
    ]
   },
   "hi": {
    "heading": "बच्चे",
    "points": [
     "आंगन सिर्फ़ 18 वर्ष या उससे अधिक उम्र के लोगों के लिए है। हम जानबूझकर बच्चों का डेटा नहीं लेते।"
    ]
   },
   "gu": {
    "heading": "બાળકો",
    "points": [
     "આંગણ ફક્ત 18 વર્ષ કે તેથી વધુ ઉંમરના લોકો માટે છે. અમે જાણીજોઈને બાળકોનો ડેટા લેતા નથી."
    ]
   }
  },
  {
   "en": {
    "heading": "Changes to this policy",
    "points": [
     "If we change this policy, we will tell you in the app. If we want to use your data for a new purpose, we will ask for your consent again."
    ]
   },
   "hi": {
    "heading": "इस नीति में बदलाव",
    "points": [
     "अगर हम यह नीति बदलते हैं, तो ऐप में आपको बताएँगे। अगर हम आपके डेटा का किसी नए काम के लिए उपयोग करना चाहेंगे, तो आपसे फिर से सहमति लेंगे।"
    ]
   },
   "gu": {
    "heading": "આ નીતિમાં ફેરફાર",
    "points": [
     "જો અમે આ નીતિ બદલીએ, તો ઍપમાં તમને જણાવીશું. જો અમે તમારા ડેટાનો નવા હેતુ માટે ઉપયોગ કરવા માંગીએ, તો તમારી સંમતિ ફરીથી લઈશું."
    ]
   }
  }
 ]
}
  $json$::jsonb
);

GRANT SELECT, INSERT ON policy_versions TO aangan_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON policy_drafts TO aangan_app;
ALTER TABLE policy_versions ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;
ALTER TABLE policy_drafts   ENABLE ROW LEVEL SECURITY, FORCE ROW LEVEL SECURITY;

-- Published texts are public; only Super Admin adds one, and nobody changes or removes one.
CREATE POLICY policy_versions_read ON policy_versions FOR SELECT TO aangan_app USING (true);
CREATE POLICY policy_versions_add ON policy_versions FOR INSERT TO aangan_app
  WITH CHECK (app_role() = 'SUPER_ADMIN');
CREATE POLICY policy_drafts_admin ON policy_drafts FOR ALL TO aangan_app
  USING (app_role() = 'SUPER_ADMIN') WITH CHECK (app_role() = 'SUPER_ADMIN');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON policy_versions, policy_drafts FROM anon, authenticated;
  END IF;
END
$$;

CREATE TRIGGER policy_versions_append_only BEFORE UPDATE OR DELETE ON policy_versions
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER policy_versions_no_truncate BEFORE TRUNCATE ON policy_versions
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();
