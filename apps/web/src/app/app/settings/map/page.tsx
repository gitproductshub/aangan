import { AdminOnly } from '../../_admin/AdminOnly';
import { MapSettings } from '../../_admin/MapSettings';

export default function MapSettingsPage() {
  return (
    <AdminOnly section="map">
      <MapSettings />
    </AdminOnly>
  );
}
