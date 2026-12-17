import type { Metadata } from 'next';
import { LockScreen } from './LockScreen';

export const metadata: Metadata = {
  title: 'Aangan · Lock account',
  robots: { index: false },
};

// "Aap nahi the?" page: opened from the new-device email (device lock, V5-23). Public; the link's token is the proof.
export default function LockPage() {
  return <LockScreen />;
}
