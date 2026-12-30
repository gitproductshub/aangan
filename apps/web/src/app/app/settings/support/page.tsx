import { AdminOnly } from '../../_admin/AdminOnly';
import { SupportRules } from '../../_admin/SupportRules';

export default function SupportSettingsPage() {
  return (
    <AdminOnly section="settings">
      <SupportRules />
    </AdminOnly>
  );
}
