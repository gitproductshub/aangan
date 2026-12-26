import { CustomerOnly } from '../_find/CustomerOnly';
import { NetworkScreen } from '../_network/NetworkScreen';

export default function NetworkPage() {
  return (
    <CustomerOnly only="BROKER">
      <NetworkScreen />
    </CustomerOnly>
  );
}
