import type { Metadata } from 'next';
import { POLICY } from '../../i18n/policy';
import { getPreferences } from '../../lib/preferences.server';
import { RegisterScreen } from './RegisterScreen';

export const metadata: Metadata = {
  title: 'Aangan · Create account',
};

// Registration (locked screen, 2 steps). The page gets the Terms / Privacy text of the current language only.
export default async function RegisterPage() {
  const { locale } = await getPreferences();
  return <RegisterScreen policy={POLICY[locale]} />;
}
