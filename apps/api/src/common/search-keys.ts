import { keyedHash } from './crypto.js';

/** So many letters of a word count, and so many words of a name. */
const LETTERS = 12;
const WORDS = 8;
/** The end of a number is how people remember it. */
const DIGITS = 4;

const wordsOf = (text: string): string[] => text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).slice(0, WORDS);
const key = (secret: string, part: string): string => keyedHash(secret, 'book-search', part).slice(0, 14);

/**
 * Names and numbers in the private book of a broker are encrypted (V5-24), and still found while he types: beside them stand keyed hashes of the
 * beginnings of every word ("ra", "ram", ...) and of the number. Without the secret nobody reads a name out of them.
 */
export function searchKeys(secret: string, name: string, phone: string | null): string[] {
  const parts = wordsOf(name).flatMap((word) => {
    const letters = [...word].slice(0, LETTERS);
    return letters.map((_, i) => letters.slice(0, i + 1).join(''));
  });
  const digits = phone ? [...Array.from({ length: phone.length - DIGITS + 1 }, (_, i) => phone.slice(0, DIGITS + i)), phone.slice(-DIGITS)] : [];
  return [...new Set([...parts, ...digits.map((d) => `#${d}`)])].map((part) => key(secret, part));
}

/** What all have to be there for these words. A number is taken as a number from 4 digits on, also written "+91 98250 12345". */
export function askedKeys(secret: string, asked: string): string[] {
  const digits = asked.replace(/\D/g, '');
  if (digits.length >= DIGITS && !/\p{L}/u.test(asked)) return [key(secret, `#${digits.length > 10 ? digits.slice(-10) : digits}`)];
  return askedWords(secret, asked);
}
/** The same without phone numbers: "123/1" are two words. */
export const askedWords = (secret: string, asked: string): string[] => wordsOf(asked).map((word) => key(secret, [...word].slice(0, LETTERS).join('')));
