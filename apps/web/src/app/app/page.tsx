import type { Metadata } from 'next';
import { MemberHome } from './MemberHome';

export const metadata: Metadata = {
  title: 'Aangan',
  robots: { index: false, follow: false },
};

// After login. The locked dashboard shell for every role replaces this in Phase 1.8.
export default function AppPage() {
  return <MemberHome />;
}
