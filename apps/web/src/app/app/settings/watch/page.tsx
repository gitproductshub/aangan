import { one, oneOf, type Query } from '../../../../lib/query';
import { AdminOnly } from '../../_admin/AdminOnly';
import { WatchScreen } from '../../_admin/WatchScreen';

/** `?alert=`: a tap on the message of the phone opens that alert; `?tab=`: one of the others first. */
export default async function WatchPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  return (
    <AdminOnly section="watch">
      <WatchScreen start={oneOf(query.tab, ['limits', 'blocked', 'use']) ?? 'alerts'} open={one(query.alert)} />
    </AdminOnly>
  );
}
