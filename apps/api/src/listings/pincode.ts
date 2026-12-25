/** Digits as people type them, also in Hindi and Gujarati letters. */
const latin = (text: string): string => text.replace(/[\u0966-\u096F\u0AE6-\u0AEF]/g, (d) => String((d.charCodeAt(0) - 0x66) % 0x80));
const PINCODE = /(?<!\d)([1-9]\d{2}) ?(\d{3})(?!\d)/;

/** The first Indian pincode in a text ("362001", "362 001"), or '' when there is none. */
export const pincodeIn = (text: string): string => PINCODE.exec(latin(text))?.slice(1).join('') ?? '';

/** What somebody typed to find a place, word by word, a pincode as one of them: "Zanzarda, Junagadh 362 001". More than five say nothing new. */
export const placeWords = (q: string): string[] =>
  latin(q)
    .replace(PINCODE, '$1$2')
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 5);
