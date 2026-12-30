import { oneOf, type Query } from '../../../../lib/query';
import { AdminOnly } from '../../_admin/AdminOnly';
import { PLACES } from '../../_admin/feature-types';
import { FeaturesScreen } from '../../_admin/FeaturesScreen';

/** `?of=`: this panel first. */
export default async function FeaturesPage({ searchParams }: { searchParams: Query }) {
  return (
    <AdminOnly section="features">
      <FeaturesScreen start={oneOf((await searchParams).of, PLACES) ?? 'CUSTOMER'} />
    </AdminOnly>
  );
}
