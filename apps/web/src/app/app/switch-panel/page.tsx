import { AdminOnly } from '../_admin/AdminOnly';
import { SwitchPanelScreen } from '../_admin/SwitchPanelScreen';

export default function SwitchPanelPage() {
  return (
    <AdminOnly section="switch-panel">
      <SwitchPanelScreen />
    </AdminOnly>
  );
}
