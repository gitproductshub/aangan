import { cache } from 'react';
import type { Locale } from '../i18n/config';
import { MESSAGES, type Messages } from '../i18n/messages';
import { type Changed, NO_CHANGE, withChanges } from './changed-texts';

/** Every page needs the words, so it never waits long for them; without an answer Aangan's own ones stand there. */
const WAIT_MS = 1500;
/** A change is on the website after so long, for everybody. */
const FRESH_MS = 15_000;

/** null = no answer. */
async function ask(): Promise<Changed | null> {
  const origin = (process.env.API_ORIGIN ?? 'http://localhost:4000').replace(/\/+$/, '');
  try {
    const res = await fetch(`${origin}/api/v1/site/texts`, { cache: 'no-store', signal: AbortSignal.timeout(WAIT_MS) });
    return res.ok ? ((await res.json()) as Changed) : null;
  } catch {
    return null;
  }
}
let kept: { at: number; texts: Promise<Changed> } | null = null;
/** Asked once in a while for all visitors together; while the server does not answer, what was known stays. */
function known(): Promise<Changed> {
  if (!kept || Date.now() - kept.at > FRESH_MS) {
    const before = kept?.texts ?? Promise.resolve(NO_CHANGE);
    kept = { at: Date.now(), texts: ask().then((now) => now ?? before) };
  }
  return kept.texts;
}
/** What is changed at this moment, for Super Admin's own pages. */
export const changedNow = async (): Promise<Changed> => (await ask()) ?? NO_CHANGE;

/** The words of a language with what Super Admin wrote instead (Phase 10.11). */
export const readTexts = cache(async (locale: Locale): Promise<Messages> => withChanges(MESSAGES[locale], (await known())[locale]));
