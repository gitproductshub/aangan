import { CustomerOnly } from '../_find/CustomerOnly';
import { OldWork } from '../_vendor/OldWork';

export default function OldWorkPage() {
  return (
    <CustomerOnly only="VENDOR">
      <OldWork />
    </CustomerOnly>
  );
}
