import type { Locale } from '../i18n/config';
import type { LivePolicy, PolicyInLanguage } from './policy';

const WAIT_MS = 3000;

/**
 * The live Terms / Privacy for the page the server sends (/terms, /privacy). Never from a cache: a member who is asked to
 * agree again must read the new text. null (API slow or asleep) = the browser loads it.
 */
export async function readPolicy(locale: Locale): Promise<PolicyInLanguage | null> {
  const origin = (process.env.API_ORIGIN ?? 'http://localhost:4000').replace(/\/+$/, '');
  try {
    const res = await fetch(`${origin}/api/v1/policy?locale=${locale}`, { cache: 'no-store', signal: AbortSignal.timeout(WAIT_MS) });
    return res.ok ? { locale, policy: (await res.json()) as LivePolicy } : null;
  } catch {
    return null;
  }
}
