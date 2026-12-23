import type { Metadata } from 'next';
import { LoginScreen } from './LoginScreen';

export const metadata: Metadata = {
  title: 'Aangan · Login',
};

// Login (locked screen).
// `?step=2fa` (from Google or registration): a half-done login, so the authenticator card is there from the first moment.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ step?: string | string[] }> }) {
  const { step } = await searchParams;
  return <LoginScreen halfDone={step === '2fa'} />;
}
