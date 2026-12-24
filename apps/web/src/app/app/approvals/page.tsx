import { one, type Query } from '../../../lib/query';
import { AdminOnly } from '../_admin/AdminOnly';
import { ApprovalsScreen } from '../_admin/ApprovalsScreen';

/** `?open=<member>`: this member's card is open (a line of the dashboard). */
export default async function ApprovalsPage({ searchParams }: { searchParams: Query }) {
  return (
    <AdminOnly section="approvals">
      <ApprovalsScreen open={one((await searchParams).open)} />
    </AdminOnly>
  );
}
