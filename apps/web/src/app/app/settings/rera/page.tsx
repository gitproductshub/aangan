import { AdminOnly } from '../../_admin/AdminOnly';
import { ReraScreen } from '../../_admin/RequestsScreen';

export default function ReraPage() {
  return (
    <AdminOnly section="rera" right="verify.rera">
      <ReraScreen />
    </AdminOnly>
  );
}
