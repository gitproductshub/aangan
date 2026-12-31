import { AdminOnly } from '../../_admin/AdminOnly';
import { PlansScreen } from '../../_admin/PlansScreen';

export default function PlansPage() {
  return (
    <AdminOnly section="settings">
      <PlansScreen />
    </AdminOnly>
  );
}
