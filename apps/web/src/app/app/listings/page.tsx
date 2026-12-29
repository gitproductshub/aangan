import { LISTING_PURPOSES } from '@aangan/validation';
import { one, type Query } from '../../../lib/query';
import { LISTING_RIGHTS } from '../../../lib/panel-menu';
import { AdminOnly } from '../_admin/AdminOnly';
import { ListingsScreen } from '../_admin/ListingsScreen';
import { SENT_STATES } from '../_admin/listing-types';

/** A member's own properties; for Super Admin, and staff whose rights open it, all of them (`?show=WAITING`, `type`, `area`, `purpose`, `late`: lines of the dashboard). */
export default async function ListingsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const [show, purpose] = [one(query.show), one(query.purpose)];
  const start = {
    show: show === 'REPORTED' ? ('REPORTED' as const) : (SENT_STATES.find((s) => s === show) ?? null),
    purpose: LISTING_PURPOSES.find((p) => p === purpose) ?? null,
    typeId: one(query.type) ?? null,
    areaId: one(query.area) ?? null,
    late: one(query.late) === '1',
  };
  return (
    <AdminOnly section="listings" right={LISTING_RIGHTS}>
      <ListingsScreen key={JSON.stringify(start)} start={start} />
    </AdminOnly>
  );
}
