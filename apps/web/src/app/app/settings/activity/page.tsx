import { AdminOnly } from '../../_admin/AdminOnly';
import { ActivityScreen } from '../../_admin/ActivityScreen';

export default function ActivityPage() {
  return (
    <AdminOnly section="activity">
      <ActivityScreen />
    </AdminOnly>
  );
}
