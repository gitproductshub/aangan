import { AdminOnly } from '../../_admin/AdminOnly';
import { ListingSettings } from '../../_admin/ListingSettings';

export default function ListingSettingsPage() {
  return (
    <AdminOnly section="listings">
      <ListingSettings />
    </AdminOnly>
  );
}
