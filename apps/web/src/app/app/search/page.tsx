import { AdminOnly } from '../_admin/AdminOnly';
import { SearchScreen } from '../_admin/SearchScreen';

export default function SearchPage() {
  return (
    <AdminOnly section="search">
      <SearchScreen />
    </AdminOnly>
  );
}
