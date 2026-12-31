import { AdminOnly } from '../_admin/AdminOnly';
import { PaymentsScreen } from '../_admin/PaymentsScreen';

export default function PaymentsPage() {
  return (
    <AdminOnly section="payments" right="finance.view">
      <PaymentsScreen />
    </AdminOnly>
  );
}
