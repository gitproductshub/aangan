import { AdminOnly } from '../../_admin/AdminOnly';
import { ListsScreen } from '../../_admin/ListsScreen';

export default async function ListsPage({ searchParams }: { searchParams: Promise<{ show?: string | string[] }> }) {
  return (
    <AdminOnly section="lists">
      <ListsScreen start={(await searchParams).show === 'cities' ? 'CITY' : 'PROPERTY'} />
    </AdminOnly>
  );
}
