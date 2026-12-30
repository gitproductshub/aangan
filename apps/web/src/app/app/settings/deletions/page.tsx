import { oneOf, type Query } from '../../../../lib/query';
import { AdminOnly } from '../../_admin/AdminOnly';
import { DELETION_TABS } from '../../_admin/control-types';
import { DeletionsScreen } from '../../_admin/DeletionsScreen';

/** `?tab=`: one of the others first. */
export default async function DeletionsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  return (
    <AdminOnly section="deletions">
      <DeletionsScreen start={oneOf(query.tab, DELETION_TABS) ?? 'back'} />
    </AdminOnly>
  );
}
