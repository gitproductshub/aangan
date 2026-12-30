import { tab } from '../../lib/texts.server';
import { LoginScreen } from './LoginScreen';

export const generateMetadata = tab('Aangan · Login');

// Login (locked screen).
// `?step=2fa` (from Google or registration): a half-done login, so the authenticator card is there from the first moment.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ step?: string | string[] }> }) {
  const { step } = await searchParams;
  return <LoginScreen halfDone={step === '2fa'} />;
}
