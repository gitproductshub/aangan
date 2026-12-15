import type { Metadata } from 'next';
import { POLICY } from '../../i18n/policy';
import { getPreferences } from '../../lib/preferences.server';
import { LoginScreen } from './LoginScreen';

export const metadata: Metadata = {
  title: 'Aangan · Login',
};

// Login (locked screen). The page gets the Terms / Privacy text of the current language only.
export default async function LoginPage() {
  const { locale } = await getPreferences();
  return <LoginScreen policy={POLICY[locale]} />;
}
