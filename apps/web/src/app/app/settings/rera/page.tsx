import { one, type Query } from '../../../../lib/query';
import { AdminOnly } from '../../_admin/AdminOnly';
import { ReraScreen } from '../../_admin/RequestsScreen';

/** `?open=<request>`: this request's card is open (a line of the dashboard). */
export default async function ReraPage({ searchParams }: { searchParams: Query }) {
  return (
    <AdminOnly section="rera" right="verify.rera">
      <ReraScreen open={one((await searchParams).open)} />
    </AdminOnly>
  );
}
