import { one, type Query } from '../../../../lib/query';
import { AdminOnly } from '../../_admin/AdminOnly';
import { ShopBadgesScreen } from '../../_admin/RequestsScreen';

/** `?open=<request>`: this request's card is open; `?late=1`: only what waits a day or longer (lines of the dashboard). */
export default async function ShopsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  return (
    <AdminOnly section="shops" right="verify.vendor">
      <ShopBadgesScreen open={one(query.open)} late={one(query.late) === '1'} />
    </AdminOnly>
  );
}
