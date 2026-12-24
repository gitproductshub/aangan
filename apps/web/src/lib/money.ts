import { fill } from '../i18n/config';
import type { Messages } from '../i18n/en';

const INDIAN = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
/** "45,67,890": the Indian way, the same in all three languages. */
export const numberText = (n: number): string => INDIAN.format(n);
export const rupees = (n: number): string => `₹${numberText(Math.round(n))}`;

/** "850 KB", "2.4 MB". */
export const sizeOfFile = (bytes: number): string => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

/** "₹45.68 lakh", "₹1.25 crore", "₹85,000": as people here say a price. */
export function priceText(n: number, words: Messages['money']): string {
  const short = (by: number) => String(Math.round((n / by) * 100) / 100);
  // 99,99,999 would read "100 lakh".
  if (n >= 9_999_500) return fill(words.crore, { n: short(10_000_000) });
  if (n >= 100_000) return fill(words.lakh, { n: short(100_000) });
  return rupees(n);
}
