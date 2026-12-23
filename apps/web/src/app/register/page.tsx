import type { Metadata } from 'next';
import { RegisterScreen } from './RegisterScreen';

export const metadata: Metadata = {
  title: 'Aangan · Create account',
};

// Registration (locked screen, 2 steps).
export default function RegisterPage() {
  return <RegisterScreen />;
}
