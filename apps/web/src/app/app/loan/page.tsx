import { CustomerOnly } from '../_find/CustomerOnly';
import { LoanScreen } from '../_help/LoanScreen';

export default function LoanPage() {
  return (
    <CustomerOnly>
      <LoanScreen />
    </CustomerOnly>
  );
}
