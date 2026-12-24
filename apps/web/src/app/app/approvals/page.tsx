import { one, type Query } from '../../../lib/query';
import { AdminOnly } from '../_admin/AdminOnly';
import { ApprovalsScreen } from '../_admin/ApprovalsScreen';

/** `?open=<member>`: this member's card is open; `?late=1`: only who waits a day or longer (lines of the dashboard). */
export default async function ApprovalsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  return (
    <AdminOnly section="approvals">
      <ApprovalsScreen open={one(query.open)} late={one(query.late) === '1'} />
    </AdminOnly>
  );
}
