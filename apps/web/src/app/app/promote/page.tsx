import { CustomerOnly } from '../_find/CustomerOnly';
import { PromoteScreen } from '../_promote/PromoteScreen';

export default function PromotePage() {
  return (
    <CustomerOnly only={['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR']} heads="OWNER">
      <PromoteScreen />
    </CustomerOnly>
  );
}
