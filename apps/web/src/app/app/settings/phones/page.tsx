import { one, type Query } from '../../../../lib/query';
import { AdminOnly } from '../../_admin/AdminOnly';
import { PhoneChangesScreen } from '../../_admin/RequestsScreen';

/** `?open=<request>`: this request's card is open; `?late=1`: only what waits a day or longer (lines of the dashboard). */
export default async function PhonesPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  return (
    <AdminOnly section="phones" right="members.phone">
      <PhoneChangesScreen open={one(query.open)} late={one(query.late) === '1'} />
    </AdminOnly>
  );
}
