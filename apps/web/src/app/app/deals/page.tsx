import { DealsScreen } from '../_deals/DealsScreen';
import { CustomerOnly } from '../_find/CustomerOnly';

export default function DealsPage() {
  return (
    <CustomerOnly only="BROKER">
      <DealsScreen />
    </CustomerOnly>
  );
}
