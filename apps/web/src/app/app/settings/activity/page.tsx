import { oneOf, type Query } from '../../../../lib/query';
import { AdminOnly } from '../../_admin/AdminOnly';
import { ActivityScreen } from '../../_admin/ActivityScreen';
import { GROUPS } from '../../_admin/control-types';

/** `?of=settings`: this group first. */
export default async function ActivityPage({ searchParams }: { searchParams: Query }) {
  return (
    <AdminOnly section="activity">
      <ActivityScreen start={oneOf((await searchParams).of, GROUPS) ?? undefined} />
    </AdminOnly>
  );
}
