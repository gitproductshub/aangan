import { AdminOnly } from '../../_admin/AdminOnly';
import { EmergencyScreen } from '../../_admin/EmergencyScreen';

export default function EmergencyPage() {
  return (
    <AdminOnly section="emergency">
      <EmergencyScreen />
    </AdminOnly>
  );
}
