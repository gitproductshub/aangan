import { tab } from '../../lib/texts.server';
import { RegisterScreen } from './RegisterScreen';

export const generateMetadata = tab('Aangan · Create account');

// Registration (locked screen, 2 steps).
export default function RegisterPage() {
  return <RegisterScreen />;
}
