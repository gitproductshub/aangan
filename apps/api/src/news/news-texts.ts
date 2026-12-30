import type { Locale } from '../common/locale.js';

type Text = readonly [title: string, text: string];

/**
 * The words of each kind of news, on the phone and behind the bell. They stand on a locked phone, so never a name, a phone number, an amount or a word of
 * anybody (DECISIONS.md, Part 10, rule 8): what happened, the rest is in the app. {n} = the number that comes with it.
 */
export const NEWS_TEXTS = {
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
  'ENQUIRY.NEW': {
    en: ['New enquiry', 'Somebody asked you. Answer soon.'],
    hi: ['नई पूछताछ', 'किसी ने आपसे पूछा है। जल्दी जवाब दें।'],
    gu: ['નવી પૂછપરછ', 'કોઈએ તમને પૂછ્યું છે. જલદી જવાબ આપો.'],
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
} as const satisfies Record<string, Record<Locale, Text>>;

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
export function newsWords(kind: string, number: number | null, locale: Locale): NewsWords | null {
  const texts: Record<Locale, Text> | undefined = (NEWS_TEXTS as Record<string, Record<Locale, Text>>)[kind];
  if (!texts) return null;
  const [title, text] = texts[locale];
  return { title, text: text.replace('{n}', String(number ?? '')) };
}
export const newsAreOn = (locale: Locale) => words(ON[locale]);
