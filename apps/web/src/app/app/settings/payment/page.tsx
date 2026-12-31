import { AdminOnly } from '../../_admin/AdminOnly';
import { PaymentScreen } from '../../_admin/PaymentScreen';

export default function PaymentPage() {
  return (
    <AdminOnly section="settings">
      <PaymentScreen />
    </AdminOnly>
  );
}
