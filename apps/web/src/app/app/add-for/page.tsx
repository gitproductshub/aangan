import { AddForMe } from '../_agreement/AddForMe';
import { CustomerOnly } from '../_find/CustomerOnly';

export default function AddForMePage() {
  return (
    <CustomerOnly>
      <AddForMe />
    </CustomerOnly>
  );
}
