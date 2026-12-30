import type { Metadata } from 'next';
import { StoppedScreen } from './StoppedScreen';

export const metadata: Metadata = {
  title: 'Aangan',
  robots: { index: false },
};

/** Where a connection that Super Admin blocked lands (P1 Security "blocked IP"; Phase 10.4). */
export default function StoppedPage() {
  return <StoppedScreen />;
}
