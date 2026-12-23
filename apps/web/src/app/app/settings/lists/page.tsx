import { AdminOnly } from '../../_admin/AdminOnly';
import { ListsScreen } from '../../_admin/ListsScreen';

export default async function ListsPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  const { show } = await searchParams;
  return (
    <AdminOnly section="lists">
      <ListsScreen start={show === 'cities' ? 'CITY' : show === 'vendors' ? 'VENDOR' : 'PROPERTY'} />
    </AdminOnly>
  );
}
