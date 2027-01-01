import { type InThree, renamed, withBrandName } from '@aangan/validation';
import type { Locale } from '../common/locale.js';
import { type Changed, NO_CHANGE } from '../texts/changed.js';

type Text = readonly [title: string, text: string];

/**
 * The words of each kind of news, on the phone and behind the bell. They stand on a locked phone, so never a name, a phone number, an amount or a word of
 * anybody (DECISIONS.md, Part 10, rule 8): what happened, the rest is in the app. {n} = the number that comes with it.
 */
export const NEWS_TEXTS = {
  'ACCOUNT.ACTIVE': {
    en: ['Your account is active', 'You can use everything of your panel.'],
    hi: ['आपका खाता चालू है', 'अब आप अपने पैनल का सब कुछ इस्तेमाल कर सकते हैं।'],
    gu: ['તમારું ખાતું ચાલુ છે', 'હવે તમે તમારી પેનલનું બધું વાપરી શકો છો.'],
  },
  'ACCOUNT.DEMO_ON': {
    en: ['Your free demo has started', 'Tap to begin.'],
    hi: ['आपका फ्री डेमो शुरू हो गया', 'शुरू करने के लिए टैप करें।'],
    gu: ['તમારો ફ્રી ડેમો શરૂ થયો', 'શરૂ કરવા ટેપ કરો.'],
  },
  'ACCOUNT.DEMO_TWO': {
    en: ['Your demo ends in two days', 'Choose a plan, so your work goes on.'],
    hi: ['आपका डेमो दो दिन में खत्म होगा', 'काम चलता रहे, इसके लिए प्लान चुनें।'],
    gu: ['તમારો ડેમો બે દિવસમાં પૂરો થશે', 'કામ ચાલુ રહે તે માટે પ્લાન પસંદ કરો.'],
  },
  'ACCOUNT.DEMO_ONE': {
    en: ['Your demo ends within a day', 'Choose a plan, so your work goes on.'],
    hi: ['आपका डेमो एक दिन में खत्म होगा', 'काम चलता रहे, इसके लिए प्लान चुनें।'],
    gu: ['તમારો ડેમો એક દિવસમાં પૂરો થશે', 'કામ ચાલુ રહે તે માટે પ્લાન પસંદ કરો.'],
  },
  'ACCOUNT.DEMO_OVER': {
    en: ['Your demo is over', 'Your work is kept. Choose a plan to go on.'],
    hi: ['आपका डेमो खत्म हो गया', 'आपका काम सुरक्षित है। आगे बढ़ने के लिए प्लान चुनें।'],
    gu: ['તમારો ડેમો પૂરો થયો', 'તમારું કામ સચવાયેલું છે. આગળ વધવા પ્લાન પસંદ કરો.'],
  },
  'ACCOUNT.PLAN_TWO': {
    en: ['Your plan ends in two days', 'Renew it, so your work goes on.'],
    hi: ['आपका प्लान दो दिन में खत्म होगा', 'काम चलता रहे, इसके लिए रिन्यू करें।'],
    gu: ['તમારો પ્લાન બે દિવસમાં પૂરો થશે', 'કામ ચાલુ રહે તે માટે રિન્યૂ કરો.'],
  },
  'ACCOUNT.PLAN_ONE': {
    en: ['Your plan ends within a day', 'Renew it, so your work goes on.'],
    hi: ['आपका प्लान एक दिन में खत्म होगा', 'काम चलता रहे, इसके लिए रिन्यू करें।'],
    gu: ['તમારો પ્લાન એક દિવસમાં પૂરો થશે', 'કામ ચાલુ રહે તે માટે રિન્યૂ કરો.'],
  },
  'ACCOUNT.PLAN_OVER': {
    en: ['Your plan is over', 'Your work is kept. Choose a plan to go on.'],
    hi: ['आपका प्लान खत्म हो गया', 'आपका काम सुरक्षित है। आगे बढ़ने के लिए प्लान चुनें।'],
    gu: ['તમારો પ્લાન પૂરો થયો', 'તમારું કામ સચવાયેલું છે. આગળ વધવા પ્લાન પસંદ કરો.'],
  },
  'ACCOUNT.PHONE': {
    en: ['Your new phone number counts', 'The old one is gone from your account.'],
    hi: ['आपका नया फ़ोन नंबर लग गया', 'पुराना नंबर आपके खाते से हट गया।'],
    gu: ['તમારો નવો ફોન નંબર લાગી ગયો', 'જૂનો નંબર તમારા ખાતામાંથી નીકળી ગયો.'],
  },
  'ACCOUNT.PHONE_REFUSED': {
    en: ['Your phone number stays the old one', 'Tap to read why.'],
    hi: ['आपका फ़ोन नंबर पुराना ही रहेगा', 'कारण पढ़ने के लिए टैप करें।'],
    gu: ['તમારો ફોન નંબર જૂનો જ રહેશે', 'કારણ વાંચવા ટેપ કરો.'],
  },
  'ACCOUNT.BADGE': {
    en: ['You have the verified badge', 'Everybody sees it beside your name.'],
    hi: ['आपको वेरिफ़ाइड बैज मिल गया', 'सबको यह आपके नाम के साथ दिखेगा।'],
    gu: ['તમને વેરિફાઇડ બેજ મળ્યો', 'બધાને તે તમારા નામ સાથે દેખાશે.'],
  },
  'ACCOUNT.BADGE_REFUSED': {
    en: ['The verified badge needs a change', 'Tap to read what to correct.'],
    hi: ['वेरिफ़ाइड बैज के लिए सुधार चाहिए', 'क्या ठीक करना है, पढ़ने के लिए टैप करें।'],
    gu: ['વેરિફાઇડ બેજ માટે સુધારો જોઈએ', 'શું સુધારવું તે વાંચવા ટેપ કરો.'],
  },
  'ACCOUNT.PAID': {
    en: ['Payment received', 'Thank you. Your plan is yours for all its days.'],
    hi: ['भुगतान मिल गया', 'धन्यवाद। प्लान अब पूरे दिनों के लिए आपका है।'],
    gu: ['ચુકવણી મળી ગઈ', 'આભાર. પ્લાન હવે બધા દિવસ માટે તમારો છે.'],
  },
  'ACCOUNT.PAY_REFUSED': {
    en: ['We did not find your payment', 'Tap to read why and what you can do.'],
    hi: ['आपका भुगतान हमें नहीं मिला', 'कारण और अगला कदम पढ़ने के लिए टैप करें।'],
    gu: ['તમારી ચુકવણી અમને મળી નહીં', 'કારણ અને આગળનું પગલું વાંચવા ટેપ કરો.'],
  },
  'ACCOUNT.PAY_LATE': {
    en: ['Your payment is still being checked', 'The plan starts by itself when it is found.'],
    hi: ['आपके भुगतान की जांच अभी चल रही है', 'मिलते ही प्लान अपने आप शुरू होगा।'],
    gu: ['તમારી ચુકવણીની તપાસ હજી ચાલુ છે', 'મળતાં જ પ્લાન આપમેળે શરૂ થશે.'],
  },
  'ACCOUNT.PLACE_PAID': {
    en: ['Payment received', 'Thank you. Your place is yours for all its days.'],
    hi: ['भुगतान मिल गया', 'धन्यवाद। जगह अब पूरे दिनों के लिए आपकी है।'],
    gu: ['ચુકવણી મળી ગઈ', 'આભાર. જગ્યા હવે બધા દિવસ માટે તમારી છે.'],
  },
  'ACCOUNT.PLACE_PAY_REFUSED': {
    en: ['We did not find your payment', 'Tap to read why and what you can do.'],
    hi: ['आपका भुगतान हमें नहीं मिला', 'कारण और अगला कदम पढ़ने के लिए टैप करें।'],
    gu: ['તમારી ચુકવણી અમને મળી નહીં', 'કારણ અને આગળનું પગલું વાંચવા ટેપ કરો.'],
  },
  'ACCOUNT.PLACE_PAY_LATE': {
    en: ['Your payment is still being checked', 'Your place starts by itself when it is found.'],
    hi: ['आपके भुगतान की जांच अभी चल रही है', 'मिलते ही आपकी जगह अपने आप शुरू होगी।'],
    gu: ['તમારી ચુકવણીની તપાસ હજી ચાલુ છે', 'મળતાં જ તમારી જગ્યા આપમેળે શરૂ થશે.'],
  },
  'ACCOUNT.PLACE_ENDS': {
    en: ['Your paid place ends within a day', 'Tap to renew it.'],
    hi: ['आपकी पेड जगह एक दिन में खत्म होगी', 'रिन्यू करने के लिए टैप करें।'],
    gu: ['તમારી પેઇડ જગ્યા એક દિવસમાં પૂરી થશે', 'રિન્યૂ કરવા ટેપ કરો.'],
  },
  'ACCOUNT.AD_YES': {
    en: ['Aangan said yes to your ad', 'Pay now, then it is on the website.'],
    hi: ['आपके विज्ञापन को आंगन ने हां कहा', 'अब भुगतान करें, फिर वह वेबसाइट पर आएगा।'],
    gu: ['તમારી જાહેરાતને આંગને હા કહી', 'હવે ચુકવણી કરો, પછી તે વેબસાઇટ પર આવશે.'],
  },
  'ACCOUNT.AD_NO': {
    en: ['Your ad cannot be shown', 'Tap to read why and change it.'],
    hi: ['आपका विज्ञापन नहीं दिखाया जा सकता', 'कारण पढ़ने और बदलने के लिए टैप करें।'],
    gu: ['તમારી જાહેરાત બતાવી શકાતી નથી', 'કારણ વાંચવા અને બદલવા ટેપ કરો.'],
  },
  'ACCOUNT.WARNING': {
    en: ['A warning from Aangan', 'Please read it now.'],
    hi: ['आंगन की ओर से चेतावनी', 'कृपया इसे अभी पढ़ें।'],
    gu: ['આંગન તરફથી ચેતવણી', 'કૃપા કરીને હમણાં વાંચો.'],
  },
  'AGREEMENT.NEW': {
    en: ['A new agreement for you', 'Agreement {n}. Read it and answer.'],
    hi: ['आपके लिए नया एग्रीमेंट', 'एग्रीमेंट {n}। पढ़ें और जवाब दें।'],
    gu: ['તમારા માટે નવો એગ્રીમેન્ટ', 'એગ્રીમેન્ટ {n}. વાંચો અને જવાબ આપો.'],
  },
  'AGREEMENT.COUNTER': {
    en: ['Other terms for an agreement', 'Agreement {n}. Read them and answer.'],
    hi: ['एग्रीमेंट की दूसरी शर्तें आईं', 'एग्रीमेंट {n}। पढ़ें और जवाब दें।'],
    gu: ['એગ્રીમેન્ટની બીજી શરતો આવી', 'એગ્રીમેન્ટ {n}. વાંચો અને જવાબ આપો.'],
  },
  'AGREEMENT.ACCEPTED': {
    en: ['Your agreement is accepted', 'Agreement {n} is active now.'],
    hi: ['आपका एग्रीमेंट मंज़ूर हो गया', 'एग्रीमेंट {n} अब चालू है।'],
    gu: ['તમારો એગ્રીમેન્ટ મંજૂર થયો', 'એગ્રીમેન્ટ {n} હવે ચાલુ છે.'],
  },
  'AGREEMENT.REFUSED': {
    en: ['An agreement was refused', 'Agreement {n}. Tap to read more.'],
    hi: ['एग्रीमेंट मंज़ूर नहीं हुआ', 'एग्रीमेंट {n}। पढ़ने के लिए टैप करें।'],
    gu: ['એગ્રીમેન્ટ મંજૂર ન થયો', 'એગ્રીમેન્ટ {n}. વાંચવા ટેપ કરો.'],
  },
  'AGREEMENT.WITHDRAWN': {
    en: ['An agreement was taken back', 'Agreement {n}. You need not answer.'],
    hi: ['एग्रीमेंट वापस ले लिया गया', 'एग्रीमेंट {n}। अब जवाब की ज़रूरत नहीं।'],
    gu: ['એગ્રીમેન્ટ પાછો લેવાયો', 'એગ્રીમેન્ટ {n}. હવે જવાબની જરૂર નથી.'],
  },
  'AGREEMENT.EXPIRED': {
    en: ['No answer in time', 'Agreement {n} is over without an answer.'],
    hi: ['समय पर जवाब नहीं आया', 'एग्रीमेंट {n} बिना जवाब के खत्म हो गया।'],
    gu: ['સમયસર જવાબ ન આવ્યો', 'એગ્રીમેન્ટ {n} જવાબ વગર પૂરો થયો.'],
  },
  'AGREEMENT.ENDED': {
    en: ['An agreement has ended', 'Agreement {n}. The record stays.'],
    hi: ['एग्रीमेंट खत्म हो गया', 'एग्रीमेंट {n}। रिकॉर्ड बना रहेगा।'],
    gu: ['એગ્રીમેન્ટ પૂરો થયો', 'એગ્રીમેન્ટ {n}. રેકોર્ડ રહેશે.'],
  },
  'AGREEMENT.DEAL': {
    en: ['The other side marked a deal', 'Agreement {n}. Tap to look.'],
    hi: ['दूसरे पक्ष ने सौदा हुआ लिखा है', 'एग्रीमेंट {n}। देखने के लिए टैप करें।'],
    gu: ['સામેવાળાએ સોદો થયો લખ્યું છે', 'એગ્રીમેન્ટ {n}. જોવા ટેપ કરો.'],
  },
  'AGREEMENT.FEE': {
    en: ['The other side marked the fee as paid', 'Agreement {n}. Tap to look.'],
    hi: ['दूसरे पक्ष ने फ़ीस मिली लिखा है', 'एग्रीमेंट {n}। देखने के लिए टैप करें।'],
    gu: ['સામેવાળાએ ફી ચૂકવાઈ લખ્યું છે', 'એગ્રીમેન્ટ {n}. જોવા ટેપ કરો.'],
  },
  'AGREEMENT.LAST_DAY': {
    en: ['Last day to answer an agreement', 'Agreement {n} waits for you.'],
    hi: ['एग्रीमेंट का जवाब देने का आखिरी दिन', 'एग्रीमेंट {n} आपका इंतज़ार कर रहा है।'],
    gu: ['એગ્રીમેન્ટનો જવાબ આપવાનો છેલ્લો દિવસ', 'એગ્રીમેન્ટ {n} તમારી રાહ જુએ છે.'],
  },
  'AGREEMENT.ENDS_SOON': {
    en: ['An agreement ends soon', 'Agreement {n} ends within a week.'],
    hi: ['एग्रीमेंट जल्द खत्म होगा', 'एग्रीमेंट {n} एक हफ़्ते में खत्म होगा।'],
    gu: ['એગ્રીમેન્ટ જલદી પૂરો થશે', 'એગ્રીમેન્ટ {n} એક અઠવાડિયામાં પૂરો થશે.'],
  },
  'ENQUIRY.NEW': {
    en: ['New enquiry', 'Somebody asked you. Answer soon.'],
    hi: ['नई पूछताछ', 'किसी ने आपसे पूछा है। जल्दी जवाब दें।'],
    gu: ['નવી પૂછપરછ', 'કોઈએ તમને પૂછ્યું છે. જલદી જવાબ આપો.'],
  },
  'ENQUIRY.GIVEN': {
    en: ['A customer was given to you', 'Tap to see him and call.'],
    hi: ['आपको एक ग्राहक दिया गया', 'देखने और कॉल करने के लिए टैप करें।'],
    gu: ['તમને એક ગ્રાહક આપવામાં આવ્યો', 'જોવા અને કૉલ કરવા ટેપ કરો.'],
  },
  'ENQUIRY.VISIT_ASKED': {
    en: ['Somebody wants to fix a visit', 'Tap to see the time and answer.'],
    hi: ['कोई विज़िट तय करना चाहता है', 'समय देखने और जवाब देने के लिए टैप करें।'],
    gu: ['કોઈ મુલાકાત નક્કી કરવા માંગે છે', 'સમય જોવા અને જવાબ આપવા ટેપ કરો.'],
  },
  'ENQUIRY.VISIT_FIXED': {
    en: ['The visit is fixed', 'Tap to see the time.'],
    hi: ['विज़िट तय हो गई', 'समय देखने के लिए टैप करें।'],
    gu: ['મુલાકાત નક્કી થઈ', 'સમય જોવા ટેપ કરો.'],
  },
  'ENQUIRY.VISIT_OFF': {
    en: ['The visit is cancelled', 'Tap to fix another time.'],
    hi: ['विज़िट रद्द हो गई', 'दूसरा समय तय करने के लिए टैप करें।'],
    gu: ['મુલાકાત રદ થઈ', 'બીજો સમય નક્કી કરવા ટેપ કરો.'],
  },
  'ENQUIRY.PARTNER': {
    en: ['An investor or land owner asks', 'Tap to see what they offer.'],
    hi: ['निवेशक या ज़मीन मालिक ने पूछा है', 'क्या देना चाहते हैं, देखने के लिए टैप करें।'],
    gu: ['રોકાણકાર કે જમીન માલિકે પૂછ્યું છે', 'શું આપવા માંગે છે તે જોવા ટેપ કરો.'],
  },
  'ENQUIRY.PAPERS': {
    en: ['Somebody asks for project papers', 'You decide who may see them.'],
    hi: ['किसी ने प्रोजेक्ट के कागज़ मांगे हैं', 'कौन देखे, यह आप तय करते हैं।'],
    gu: ['કોઈએ પ્રોજેક્ટના કાગળ માંગ્યા છે', 'કોણ જુએ તે તમે નક્કી કરો છો.'],
  },
  'ENQUIRY.PAPERS_OPEN': {
    en: ['The project papers are open for you', 'Tap to read them.'],
    hi: ['प्रोजेक्ट के कागज़ आपके लिए खुल गए', 'पढ़ने के लिए टैप करें।'],
    gu: ['પ્રોજેક્ટના કાગળ તમારા માટે ખૂલી ગયા', 'વાંચવા ટેપ કરો.'],
  },
  'ENQUIRY.PAPERS_REFUSED': {
    en: ['The project papers stay closed', 'Your request was refused.'],
    hi: ['प्रोजेक्ट के कागज़ नहीं खुले', 'आपकी मांग मंज़ूर नहीं हुई।'],
    gu: ['પ્રોજેક્ટના કાગળ ખૂલ્યા નથી', 'તમારી માંગ મંજૂર થઈ નથી.'],
  },
  'ENQUIRY.REVIEW_SHOWN': {
    en: ['Your review is up', 'Everybody can read it now, without your name.'],
    hi: ['आपका रिव्यू दिख रहा है', 'अब इसे सब पढ़ सकते हैं, आपके नाम के बिना।'],
    gu: ['તમારો રિવ્યૂ દેખાય છે', 'હવે બધા તેને વાંચી શકે છે, તમારા નામ વિના.'],
  },
  'ENQUIRY.REVIEW_REFUSED': {
    en: ['Your review is not shown', 'Your stars still count. Tap to read why.'],
    hi: ['आपका रिव्यू नहीं दिखेगा', 'आपके स्टार गिने जाएंगे। कारण पढ़ने के लिए टैप करें।'],
    gu: ['તમારો રિવ્યૂ નહીં દેખાય', 'તમારા સ્ટાર ગણાશે. કારણ વાંચવા ટેપ કરો.'],
  },
  'ENQUIRY.REVIEW': {
    en: ['A customer wrote a review', 'It stands on the page of your shop.'],
    hi: ['एक ग्राहक ने रिव्यू लिखा', 'यह आपकी दुकान के पेज पर है।'],
    gu: ['એક ગ્રાહકે રિવ્યૂ લખ્યો', 'તે તમારી દુકાનના પેજ પર છે.'],
  },
  'ENQUIRY.SAME_CUSTOMER': {
    en: ['Your customer stays yours', 'Another broker brought him; you were first.'],
    hi: ['आपका ग्राहक आपका ही रहेगा', 'दूसरा ब्रोकर भी उसे लाया; आप पहले थे।'],
    gu: ['તમારો ગ્રાહક તમારો જ રહેશે', 'બીજો બ્રોકર પણ તેને લાવ્યો; તમે પહેલા હતા.'],
  },
  'LISTING.LIVE': {
    en: ['Your property is live', 'Buyers can see it now.'],
    hi: ['आपकी प्रॉपर्टी लाइव है', 'अब खरीदार इसे देख सकते हैं।'],
    gu: ['તમારી પ્રોપર્ટી લાઇવ છે', 'હવે ખરીદદારો તેને જોઈ શકે છે.'],
  },
  'LISTING.REFUSED': {
    en: ['Your property needs a change', 'Tap to see what to correct.'],
    hi: ['आपकी प्रॉपर्टी में सुधार चाहिए', 'क्या ठीक करना है, देखने के लिए टैप करें।'],
    gu: ['તમારી પ્રોપર્ટીમાં સુધારો જોઈએ', 'શું સુધારવું તે જોવા ટેપ કરો.'],
  },
  'LISTING.TAKEN_AWAY': {
    en: ['Aangan took your property down', 'Write to support if you have a question.'],
    hi: ['Aangan ने आपकी प्रॉपर्टी हटा दी', 'कोई सवाल हो तो सपोर्ट को लिखें।'],
    gu: ['Aangan એ તમારી પ્રોપર્ટી હટાવી', 'કોઈ સવાલ હોય તો સપોર્ટને લખો.'],
  },
  'LISTING.BACK': {
    en: ['Your property is back', 'Aangan brought it back. Tap to see it.'],
    hi: ['आपकी प्रॉपर्टी वापस आ गई', 'Aangan इसे वापस लाया है। देखने के लिए टैप करें।'],
    gu: ['તમારી પ્રોપર્ટી પાછી આવી', 'Aangan તેને પાછી લાવ્યું છે. જોવા ટેપ કરો.'],
  },
  'LISTING.ASK': {
    en: ['Is your property still available?', 'One tap keeps it on the website.'],
    hi: ['क्या आपकी प्रॉपर्टी अब भी उपलब्ध है?', 'एक टैप से यह वेबसाइट पर बनी रहेगी।'],
    gu: ['તમારી પ્રોપર્ટી હજી ઉપલબ્ધ છે?', 'એક ટેપથી તે વેબસાઇટ પર રહેશે.'],
  },
  'LISTING.HIDDEN': {
    en: ['Your property is hidden now', 'Nobody told us it is available. One tap brings it back.'],
    hi: ['आपकी प्रॉपर्टी अभी छिपी है', 'उपलब्ध है या नहीं, पता नहीं चला। एक टैप से वापस लाएं।'],
    gu: ['તમારી પ્રોપર્ટી હાલ છુપાયેલી છે', 'ઉપલબ્ધ છે કે નહીં તે ખબર નથી. એક ટેપથી પાછી લાવો.'],
  },
  'LISTING.ENDS': {
    en: ['Your property ends within a week', 'Renew it with one tap.'],
    hi: ['आपकी प्रॉपर्टी एक हफ़्ते में हटेगी', 'एक टैप से इसे रिन्यू करें।'],
    gu: ['તમારી પ્રોપર્ટી એક અઠવાડિયામાં હટશે', 'એક ટેપથી તેને રિન્યૂ કરો.'],
  },
  'LISTING.OVER': {
    en: ['Your property is off the website', 'Its time is over. Renew it with one tap.'],
    hi: ['आपकी प्रॉपर्टी वेबसाइट से हट गई', 'समय पूरा हो गया। एक टैप से रिन्यू करें।'],
    gu: ['તમારી પ્રોપર્ટી વેબસાઇટ પરથી હટી ગઈ', 'સમય પૂરો થયો. એક ટેપથી રિન્યૂ કરો.'],
  },
  'LISTING.PROJECT_LIVE': {
    en: ['Your project is live', 'Buyers can see it now.'],
    hi: ['आपका प्रोजेक्ट लाइव है', 'अब खरीदार इसे देख सकते हैं।'],
    gu: ['તમારો પ્રોજેક્ટ લાઇવ છે', 'હવે ખરીદદારો તેને જોઈ શકે છે.'],
  },
  'LISTING.PROJECT_REFUSED': {
    en: ['Your project needs a change', 'Tap to see what to correct.'],
    hi: ['आपके प्रोजेक्ट में सुधार चाहिए', 'क्या ठीक करना है, देखने के लिए टैप करें।'],
    gu: ['તમારા પ્રોજેક્ટમાં સુધારો જોઈએ', 'શું સુધારવું તે જોવા ટેપ કરો.'],
  },
  'LISTING.FEATURED': {
    en: ['Your property is Featured now', 'It stands on the start page of the website.'],
    hi: ['आपकी प्रॉपर्टी अब फ़ीचर्ड है', 'यह वेबसाइट के पहले पेज पर दिखेगी।'],
    gu: ['તમારી પ્રોપર્ટી હવે ફીચર્ડ છે', 'તે વેબસાઇટના પહેલા પેજ પર દેખાશે.'],
  },
  'LISTING.PROJECT_FEATURED': {
    en: ['Your project is Featured now', 'It stands on the start page of the website.'],
    hi: ['आपका प्रोजेक्ट अब फ़ीचर्ड है', 'यह वेबसाइट के पहले पेज पर दिखेगा।'],
    gu: ['તમારો પ્રોજેક્ટ હવે ફીચર્ડ છે', 'તે વેબસાઇટના પહેલા પેજ પર દેખાશે.'],
  },
  'REMINDER.CALL': {
    en: ['Time to call a customer', 'Tap to see whom.'],
    hi: ['ग्राहक को कॉल करने का समय', 'किसे करना है, देखने के लिए टैप करें।'],
    gu: ['ગ્રાહકને કૉલ કરવાનો સમય', 'કોને કરવો તે જોવા ટેપ કરો.'],
  },
  'REMINDER.NOTE': {
    en: ['A reminder from your diary', 'Tap to read it.'],
    hi: ['आपकी डायरी का रिमाइंडर', 'पढ़ने के लिए टैप करें।'],
    gu: ['તમારી ડાયરીનું રિમાઇન્ડર', 'વાંચવા ટેપ કરો.'],
  },
  'REMINDER.VISIT': {
    en: ['You have a visit soon', 'Within two hours. Tap for the details.'],
    hi: ['आपकी विज़िट जल्द है', 'दो घंटे के अंदर। जानकारी के लिए टैप करें।'],
    gu: ['તમારી મુલાકાત જલદી છે', 'બે કલાકની અંદર. માહિતી માટે ટેપ કરો.'],
  },
  'SUPPORT.ANSWER': {
    en: ['Support has answered you', 'Ticket {n}. Tap to read the answer.'],
    hi: ['सपोर्ट ने जवाब दिया है', 'टिकट {n}। जवाब पढ़ने के लिए टैप करें।'],
    gu: ['સપોર્ટે જવાબ આપ્યો છે', 'ટિકિટ {n}. જવાબ વાંચવા ટેપ કરો.'],
  },
  'SUPPORT.SOLVED': {
    en: ['Your ticket is solved', 'Ticket {n}. Tell us how support was.'],
    hi: ['आपका टिकट हल हो गया', 'टिकट {n}। बताएं सपोर्ट कैसा रहा।'],
    gu: ['તમારી ટિકિટ ઉકેલાઈ ગઈ', 'ટિકિટ {n}. સપોર્ટ કેવો રહ્યો તે જણાવો.'],
  },
  'WORK.APPROVE': {
    en: ['A new member waits for approval', 'Tap to decide.'],
    hi: ['नया सदस्य मंज़ूरी का इंतज़ार कर रहा है', 'फ़ैसला करने के लिए टैप करें।'],
    gu: ['નવા સભ્ય મંજૂરીની રાહ જુએ છે', 'નિર્ણય લેવા ટેપ કરો.'],
  },
  'WORK.MEMBER': {
    en: ['A new member has joined', 'Tap to see who.'],
    hi: ['नया सदस्य जुड़ा है', 'कौन है, देखने के लिए टैप करें।'],
    gu: ['નવા સભ્ય જોડાયા છે', 'કોણ છે તે જોવા ટેપ કરો.'],
  },
  'WORK.LISTING': {
    en: ['A property waits for approval', 'Tap to check it.'],
    hi: ['एक प्रॉपर्टी को मंज़ूरी चाहिए', 'जांचने के लिए टैप करें।'],
    gu: ['એક પ્રોપર્ટી મંજૂરીની રાહ જુએ છે', 'ચકાસવા ટેપ કરો.'],
  },
  'WORK.PROJECT': {
    en: ['A project waits for approval', 'Tap to check it.'],
    hi: ['एक प्रोजेक्ट को मंज़ूरी चाहिए', 'जांचने के लिए टैप करें।'],
    gu: ['એક પ્રોજેક્ટ મંજૂરીની રાહ જુએ છે', 'ચકાસવા ટેપ કરો.'],
  },
  'WORK.DELETE': {
    en: ['A member wants to delete the account', 'Tap to see who.'],
    hi: ['एक सदस्य खाता हटाना चाहता है', 'कौन है, देखने के लिए टैप करें।'],
    gu: ['એક સભ્ય ખાતું કાઢવા માંગે છે', 'કોણ છે તે જોવા ટેપ કરો.'],
  },
  'WORK.PAYMENT': {
    en: ['A payment waits for a check', 'Look for its number in your bank app.'],
    hi: ['एक भुगतान की जांच बाकी है', 'उसका नंबर अपने बैंक ऐप में देखें।'],
    gu: ['એક ચુકવણીની તપાસ બાકી છે', 'તેનો નંબર તમારી બેંક એપમાં જુઓ.'],
  },
  'WORK.PAYMENTS': {
    en: ['Payments still wait for a check', 'Still open {n}. Tap to check them.'],
    hi: ['भुगतान की जांच अभी बाकी है', 'अभी बाकी {n}। जांचने के लिए टैप करें।'],
    gu: ['ચુકવણીની તપાસ હજી બાકી છે', 'હજી બાકી {n}. ચકાસવા ટેપ કરો.'],
  },
  'WORK.AD': {
    en: ['A member asks for an ad', 'A banner or an event. Tap to decide.'],
    hi: ['एक सदस्य विज्ञापन चाहता है', 'बैनर या इवेंट। फैसला करने के लिए टैप करें।'],
    gu: ['એક સભ્યને જાહેરાત જોઈએ છે', 'બેનર કે ઇવેન્ટ. નિર્ણય લેવા ટેપ કરો.'],
  },
  'WORK.PHONE': {
    en: ['A phone number change waits', 'Tap to decide.'],
    hi: ['फ़ोन नंबर बदलने की मांग आई है', 'फ़ैसला करने के लिए टैप करें।'],
    gu: ['ફોન નંબર બદલવાની માંગ આવી છે', 'નિર્ણય લેવા ટેપ કરો.'],
  },
  'WORK.RERA': {
    en: ['A RERA number waits for a check', 'Tap to check it.'],
    hi: ['एक RERA नंबर की जांच बाकी है', 'जांचने के लिए टैप करें।'],
    gu: ['એક RERA નંબરની ચકાસણી બાકી છે', 'ચકાસવા ટેપ કરો.'],
  },
  'WORK.SHOP': {
    en: ['A shop waits for a check', 'Tap to check it.'],
    hi: ['एक दुकान की जांच बाकी है', 'जांचने के लिए टैप करें।'],
    gu: ['એક દુકાનની ચકાસણી બાકી છે', 'ચકાસવા ટેપ કરો.'],
  },
  'WORK.PAPERS': {
    en: ['Project papers wait for you', 'Somebody may see them once you say yes.'],
    hi: ['प्रोजेक्ट के कागज़ की मांग देखनी है', 'आपकी हां के बाद ही कोई देख पाएगा।'],
    gu: ['પ્રોજેક્ટના કાગળ તમારી રાહ જુએ છે', 'તમારી હા પછી જ કોઈ જોઈ શકશે.'],
  },
  'WORK.TICKET': {
    en: ['A new ticket', 'Ticket {n} waits for an answer.'],
    hi: ['नया टिकट', 'टिकट {n} जवाब का इंतज़ार कर रहा है।'],
    gu: ['નવી ટિકિટ', 'ટિકિટ {n} જવાબની રાહ જુએ છે.'],
  },
  'WORK.TICKET_GIVEN': {
    en: ['A ticket was given to you', 'Ticket {n}. Tap to answer.'],
    hi: ['आपको एक टिकट दिया गया', 'टिकट {n}। जवाब देने के लिए टैप करें।'],
    gu: ['તમને એક ટિકિટ આપવામાં આવી', 'ટિકિટ {n}. જવાબ આપવા ટેપ કરો.'],
  },
  'WORK.TICKET_MORE': {
    en: ['A member wrote again', 'Ticket {n}. Tap to read it.'],
    hi: ['सदस्य ने फिर लिखा है', 'टिकट {n}। पढ़ने के लिए टैप करें।'],
    gu: ['સભ્યએ ફરી લખ્યું છે', 'ટિકિટ {n}. વાંચવા ટેપ કરો.'],
  },
  'WORK.TICKET_SOON': {
    en: ['A ticket is almost late', 'Ticket {n}. Less than an hour is left.'],
    hi: ['टिकट का समय खत्म होने वाला है', 'टिकट {n}। एक घंटे से कम बचा है।'],
    gu: ['ટિકિટનો સમય પૂરો થવામાં છે', 'ટિકિટ {n}. એક કલાકથી ઓછો સમય બાકી.'],
  },
  'WORK.TICKET_LATE': {
    en: ['A ticket is late', 'Ticket {n} has no answer yet.'],
    hi: ['एक टिकट लेट हो गया', 'टिकट {n} का अब तक जवाब नहीं गया।'],
    gu: ['એક ટિકિટ મોડી થઈ', 'ટિકિટ {n} નો હજી જવાબ નથી ગયો.'],
  },
  'WORK.TICKET_UP': {
    en: ['A ticket was sent on', 'Ticket {n}. The team needs your help.'],
    hi: ['एक टिकट आगे भेजा गया', 'टिकट {n}। टीम को आपकी मदद चाहिए।'],
    gu: ['એક ટિકિટ આગળ મોકલાઈ', 'ટિકિટ {n}. ટીમને તમારી મદદ જોઈએ.'],
  },
  'WORK.COMPLAINT': {
    en: ['A new complaint', 'Tap to read it.'],
    hi: ['नई शिकायत', 'पढ़ने के लिए टैप करें।'],
    gu: ['નવી ફરિયાદ', 'વાંચવા ટેપ કરો.'],
  },
  'WORK.COMPLAINT_UP': {
    en: ['A complaint was sent on to you', 'Tap to decide.'],
    hi: ['एक शिकायत आपको भेजी गई', 'फ़ैसला करने के लिए टैप करें।'],
    gu: ['એક ફરિયાદ તમને મોકલાઈ', 'નિર્ણય લેવા ટેપ કરો.'],
  },
  'WORK.ALERT': {
    en: ['Something needs your look', 'An unusual thing on Aangan. Tap to see it.'],
    hi: ['एक बात पर आपका ध्यान चाहिए', 'आंगन पर कुछ असामान्य हुआ। देखने के लिए टैप करें।'],
    gu: ['એક વાત પર તમારું ધ્યાન જોઈએ', 'આંગન પર કંઈક અસામાન્ય થયું. જોવા ટેપ કરો.'],
  },
  'WORK.REVIEW': {
    en: ['A review waits for you', 'Read it, then show it or not.'],
    hi: ['एक रिव्यू आपकी राह देख रहा है', 'पढ़ें, फिर दिखाएं या न दिखाएं।'],
    gu: ['એક રિવ્યૂ તમારી રાહ જુએ છે', 'વાંચો, પછી બતાવો કે ન બતાવો.'],
  },
  'WORK.CALL': {
    en: ['You promised to call back today', 'Tap to see whom.'],
    hi: ['आज आपने कॉल करने को कहा था', 'किसे करना है, देखने के लिए टैप करें।'],
    gu: ['આજે તમે કૉલ કરવાનું કહ્યું હતું', 'કોને કરવો તે જોવા ટેપ કરો.'],
  },
} as const satisfies Record<string, Record<Locale, Text>>;
export type NewsKind = keyof typeof NEWS_TEXTS;
export const NEWS_KINDS = Object.keys(NEWS_TEXTS) as NewsKind[];
/** For the change log, where words of the time stay as they were written. */
export const newsTitle = (kind: string): string => (NEWS_TEXTS as Record<string, Record<Locale, Text>>)[kind]?.en[0] ?? kind;

/** The first one, right after he said yes: now he knows how it looks. */
const ON: Record<Locale, Text> = {
  en: ['Notifications are on', 'Aangan tells you here from now on.'],
  hi: ['सूचनाएं चालू हैं', 'अब से आंगन आपको यहीं बताएगा।'],
  gu: ['સૂચનાઓ ચાલુ છે', 'હવેથી આંગન તમને અહીં જણાવશે.'],
};

export interface NewsWords {
  title: string;
  text: string;
}
const words = ([title, text]: Text): NewsWords => ({ title, text });

/** null = a kind this version does not know (an older server beside a newer database). */
export function newsWords(kind: string, number: number | null, locale: Locale, changed: Changed = NO_CHANGE, name: InThree | null = null): NewsWords | null {
  const texts: Record<Locale, Text> | undefined = (NEWS_TEXTS as Record<string, Record<Locale, Text>>)[kind];
  if (!texts) return null;
  const [title, text] = texts[locale].map((ours, i) => withBrandName(changed[locale][`${kind}.${i}`] ?? ours, name)) as [string, string];
  // Without a number (the list of Super Admin): "Ticket. Tap to read the answer."
  return { title, text: number === null ? text.replace(' {n}', '') : text.replace('{n}', String(number)) };
}
export const newsAreOn = (locale: Locale, name: InThree | null) => renamed(words(ON[locale]), name);
