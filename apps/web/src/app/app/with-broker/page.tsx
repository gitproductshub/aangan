import { ChooseProperty } from '../_agreement/GiveToBroker';
import { CustomerOnly } from '../_find/CustomerOnly';

export default function WithBrokerPage() {
  return (
    <CustomerOnly broker developer>
      <ChooseProperty />
    </CustomerOnly>
  );
}
