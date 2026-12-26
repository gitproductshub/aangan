import { CommissionScreen } from '../../_deals/CommissionScreen';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default function CommissionPage() {
  return (
    <CustomerOnly only="BROKER">
      <CommissionScreen />
    </CustomerOnly>
  );
}
