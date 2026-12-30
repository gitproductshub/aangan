import { one, type Query } from '../../../lib/query';
import { AdminOnly } from '../_admin/AdminOnly';
import { OwnStart } from '../_own/OwnStart';

/** `?to=/app/enquiries/...`: what a piece of news of Aangan is about; only a page of the panel. */
export default async function OwnPage({ searchParams }: { searchParams: Query }) {
  const to = one((await searchParams).to);
  return (
    <AdminOnly section="own">
      <OwnStart to={to && /^\/app([/?][\w/?=&-]*)?$/.test(to) ? to : null} />
    </AdminOnly>
  );
}
