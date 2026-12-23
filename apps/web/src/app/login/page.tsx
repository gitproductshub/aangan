import type { Metadata } from 'next';
import { POLICY } from '../../i18n/policy';
import { getPreferences } from '../../lib/preferences.server';
import { LoginScreen } from './LoginScreen';

export const metadata: Metadata = {
  title: 'Aangan · Login',
};

// Login (locked screen). The page gets the Terms / Privacy text of the current language only.
// `?step=2fa` (from Google or registration): a half-done login, so the authenticator card is there from the first moment.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ step?: string | string[] }> }) {
  const [{ locale }, { step }] = await Promise.all([getPreferences(), searchParams]);
  return <LoginScreen policy={POLICY[locale]} halfDone={step === '2fa'} />;
}
