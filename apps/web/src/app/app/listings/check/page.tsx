import { one, type Query } from '../../../../lib/query';
import { AdminOnly } from '../../_admin/AdminOnly';
import { ChecksScreen } from '../../_admin/ChecksScreen';

/** Properties that look like one, and poor photos (P7 "Listing"; Phase 9.8). `of`: only the pairs of this property. */
export default async function CheckPage({ searchParams }: { searchParams: Query }) {
  const { of, show } = await searchParams;
  return (
    <AdminOnly section="listings" right="listings.check">
      <ChecksScreen key={one(of) ?? ''} of={one(of) || null} photos={one(show) === 'photos'} />
    </AdminOnly>
  );
}
