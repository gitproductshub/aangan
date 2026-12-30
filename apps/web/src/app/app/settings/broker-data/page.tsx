import { AdminOnly } from '../../_admin/AdminOnly';
import { PrivateDataScreen } from '../../_admin/PrivateDataScreen';

export default function BrokerDataPage() {
  return (
    <AdminOnly section="broker-data">
      <PrivateDataScreen />
    </AdminOnly>
  );
}
