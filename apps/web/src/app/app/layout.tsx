import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppGate } from './AppGate';

export const metadata: Metadata = {
  title: 'Aangan',
  robots: { index: false, follow: false },
};

// Everything after login: the panel of the member's role, or the screen of the account state (Phase 1.8).
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppGate>{children}</AppGate>;
}
