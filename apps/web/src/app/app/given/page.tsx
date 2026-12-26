import { GivenScreen } from '../_agreement/GivenScreen';
import { CustomerOnly } from '../_find/CustomerOnly';

export default function GivenPage() {
  return (
    <CustomerOnly only="BROKER">
      <GivenScreen />
    </CustomerOnly>
  );
}
