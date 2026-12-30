import type { Metadata } from 'next';
import type { Query } from '../../lib/query';
import { StoppedScreen } from './StoppedScreen';

export const metadata: Metadata = {
  title: 'Aangan',
  robots: { index: false },
};

/** Where a connection that Super Admin blocked lands (P1 Security "blocked IP"; Phase 10.4); `?why=care`: Aangan is closed for a while (P1 "Maintenance mode"; Phase 10.6). */
export default async function StoppedPage({ searchParams }: { searchParams: Query }) {
  return <StoppedScreen care={(await searchParams).why === 'care'} />;
}
