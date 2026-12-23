import { AdminOnly } from '../../_admin/AdminOnly';
import { PhoneChangesScreen } from '../../_admin/RequestsScreen';

export default function PhonesPage() {
  return (
    <AdminOnly section="phones" right="members.phone">
      <PhoneChangesScreen />
    </AdminOnly>
  );
}
