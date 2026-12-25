import { AdminOnly } from '../../_admin/AdminOnly';
import { ListsScreen } from '../../_admin/ListsScreen';

/** `?show=vendors`, `?show=cities`: that tab. */
export default function ListsPage() {
  return (
    <AdminOnly section="lists">
      <ListsScreen />
    </AdminOnly>
  );
}
