import type { Locale } from './config';
import { en, type Messages } from './en';
import { gu } from './gu';
import { hi } from './hi';

export type { Messages };

// Used on the server only: the page gets the texts of one language, not all three.
export const MESSAGES: Record<Locale, Messages> = { en, hi, gu };
