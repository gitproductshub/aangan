import { CustomerOnly } from '../_find/CustomerOnly';
import { BrokersScreen } from '../_sales/BrokersScreen';

export default function BrokersPage() {
  return (
    <CustomerOnly only={['BUILDER', 'DEVELOPER']} heads="OWNER">
      <BrokersScreen />
    </CustomerOnly>
  );
}
