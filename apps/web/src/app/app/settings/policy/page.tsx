import { AdminOnly } from '../../_admin/AdminOnly';
import { PolicyScreen } from '../../_admin/PolicyScreen';

export default function PolicyEditPage() {
  return (
    <AdminOnly section="policy">
      <PolicyScreen />
    </AdminOnly>
  );
}
