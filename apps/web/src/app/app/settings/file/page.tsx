import { AdminOnly } from '../../_admin/AdminOnly';
import { SettingsFileScreen } from '../../_admin/SettingsFileScreen';

export default function SettingsFilePage() {
  return (
    <AdminOnly section="file">
      <SettingsFileScreen />
    </AdminOnly>
  );
}
