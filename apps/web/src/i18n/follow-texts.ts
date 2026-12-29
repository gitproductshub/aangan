import type { FollowList } from '@aangan/validation';
import type { Locale } from './config';

/** What support writes on WhatsApp (P7 "Call/WhatsApp template"; Phase 9.9): in the language of the member, not of who works here, so all three stand together. */
export const FOLLOW_TEXTS: Record<Locale, Record<FollowList, string>> = {
  en: {
    TODAY: 'Hello {name}, this is Aangan. We said that we would talk again today. When can we call you?',
    ENDING: 'Hello {name}, this is Aangan. Your free days end on {d}. Is all going well? To go on, choose a plan in the app. We are glad to help.',
    OVER: 'Hello {name}, this is Aangan. Your free days are over. Your data is safe, and your properties come back as soon as you choose a plan. Can we help you?',
    WAITING: 'Hello {name}, this is Aangan. Your registration is not finished yet. Can we help you? You can answer here.',
    NEW: 'Hello {name}, welcome to Aangan. We help you with the first steps: your profile, your first property and your RERA number. When can we call you?',
  },
  hi: {
    TODAY: 'नमस्ते {name}, यह Aangan है। हमने आज फिर बात करने को कहा था। आपको कब कॉल करें?',
    ENDING: 'नमस्ते {name}, यह Aangan है। आपके फ़्री दिन {d} को ख़त्म हो रहे हैं। सब ठीक चल रहा है? आगे चलाने के लिए ऐप में प्लान चुनें। मदद चाहिए तो बताएँ।',
    OVER: 'नमस्ते {name}, यह Aangan है। आपके फ़्री दिन ख़त्म हो गए हैं। आपका डेटा सुरक्षित है, प्लान चुनते ही आपकी प्रॉपर्टी फिर दिखेंगी। क्या हम मदद करें?',
    WAITING: 'नमस्ते {name}, यह Aangan है। आपका रजिस्ट्रेशन अभी पूरा नहीं हुआ है। क्या हम मदद करें? आप यहीं जवाब दे सकते हैं।',
    NEW: 'नमस्ते {name}, Aangan में स्वागत है। हम पहले कदमों में मदद करेंगे: प्रोफ़ाइल, पहली प्रॉपर्टी और RERA नंबर। आपको कब कॉल करें?',
  },
  gu: {
    TODAY: 'નમસ્તે {name}, આ Aangan છે. આપણે આજે ફરી વાત કરવાનું કહ્યું હતું. તમને ક્યારે કૉલ કરીએ?',
    ENDING: 'નમસ્તે {name}, આ Aangan છે. તમારા ફ્રી દિવસ {d} ના રોજ પૂરા થાય છે. બધું બરાબર ચાલે છે? આગળ ચલાવવા ઍપમાં પ્લાન પસંદ કરો. મદદ જોઈએ તો કહો.',
    OVER: 'નમસ્તે {name}, આ Aangan છે. તમારા ફ્રી દિવસ પૂરા થઈ ગયા છે. તમારો ડેટા સુરક્ષિત છે, પ્લાન પસંદ કરતાં જ તમારી પ્રોપર્ટી ફરી દેખાશે. અમે મદદ કરીએ?',
    WAITING: 'નમસ્તે {name}, આ Aangan છે. તમારું રજિસ્ટ્રેશન હજી પૂરું થયું નથી. અમે મદદ કરીએ? તમે અહીં જ જવાબ આપી શકો છો.',
    NEW: 'નમસ્તે {name}, Aangan માં સ્વાગત છે. અમે પહેલાં પગલાંમાં મદદ કરીશું: પ્રોફાઇલ, પહેલી પ્રોપર્ટી અને RERA નંબર. તમને ક્યારે કૉલ કરીએ?',
  },
};
