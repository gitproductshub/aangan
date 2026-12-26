import { latinDigits, PINCODE } from '@aangan/validation';

/** What somebody typed to find a place, word by word, a pincode as one of them: "Zanzarda, Junagadh 362 001". More than five say nothing new. */
export const placeWords = (q: string): string[] =>
  latinDigits(q)
    .replace(PINCODE, '$1$2')
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 5);
