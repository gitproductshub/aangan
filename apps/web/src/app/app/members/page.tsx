import { isCity } from '@aangan/validation';
import { one, oneOf, type Query } from '../../../lib/query';
import { AdminOnly } from '../_admin/AdminOnly';
import { MEMBER_ROLES, STATE_FILTERS } from '../_admin/member-types';
import { MembersScreen } from '../_admin/MembersScreen';
import { CareScreen } from '../_care/CareScreen';

/** `?status=` / `?role=` / `?city=` / `?all=1`: a card or a line of the dashboard. */
export default async function MembersPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const city = one(query.city);
  const view = { role: oneOf(query.role, MEMBER_ROLES), status: oneOf(query.status, STATE_FILTERS), city: isCity(city) ? city : null };
  const filters = Object.values(view).map((v) => v ?? '');
  const from = one(query.all) || filters.some(Boolean) ? `/${filters.join('/')}` : '';
  return (
    <AdminOnly section="members" right="members.view" staff={<CareScreen />}>
      <MembersScreen key={from} start={{ from, view }} />
    </AdminOnly>
  );
}
