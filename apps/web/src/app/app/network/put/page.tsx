import { CustomerOnly } from '../../_find/CustomerOnly';
import { PutWhich } from '../../_network/PutIn';

export default function PutPage() {
  return (
    <CustomerOnly only="BROKER">
      <PutWhich />
    </CustomerOnly>
  );
}
