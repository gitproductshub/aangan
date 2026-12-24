import { one, type Query } from '../../../../lib/query';
import { AdminOnly } from '../../_admin/AdminOnly';
import { PhoneChangesScreen } from '../../_admin/RequestsScreen';

/** `?open=<request>`: this request's card is open (a line of the dashboard). */
export default async function PhonesPage({ searchParams }: { searchParams: Query }) {
  return (
    <AdminOnly section="phones" right="members.phone">
      <PhoneChangesScreen open={one((await searchParams).open)} />
    </AdminOnly>
  );
}
