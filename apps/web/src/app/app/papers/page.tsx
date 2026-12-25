import { CustomerOnly } from '../_find/CustomerOnly';
import { PapersScreen } from '../_help/PapersScreen';

export default function PapersPage() {
  return (
    <CustomerOnly>
      <PapersScreen />
    </CustomerOnly>
  );
}
