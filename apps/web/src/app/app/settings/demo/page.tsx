import { one, oneOf, type Query } from '../../../../lib/query';
import { AdminOnly } from '../../_admin/AdminOnly';
import { DEMO_LISTS } from '../../_admin/demo-types';
import { DemoScreen } from '../../_admin/DemoScreen';

/** `?tab=invites`; `?show=ending`: that list; `?open=<member>`: his demo is open to change (lines of the dashboard). */
export default async function DemoPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  return (
    <AdminOnly section="demo">
      <DemoScreen start={oneOf(query.tab, ['invites']) ?? 'members'} show={oneOf(query.show, DEMO_LISTS) ?? 'running'} open={one(query.open)} />
    </AdminOnly>
  );
}
