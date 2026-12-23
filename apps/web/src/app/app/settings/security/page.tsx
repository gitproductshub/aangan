import { AdminOnly } from '../../_admin/AdminOnly';
import { SecurityScreen } from '../../_admin/SecurityScreen';

export default function SecurityPage() {
  return (
    <AdminOnly section="security">
      <SecurityScreen />
    </AdminOnly>
  );
}
