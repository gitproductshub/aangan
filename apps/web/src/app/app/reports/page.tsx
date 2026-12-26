import { ReportsScreen } from '../_board/ReportsScreen';
import { CustomerOnly } from '../_find/CustomerOnly';

export default function ReportsPage() {
  return (
    <CustomerOnly only="BROKER">
      <ReportsScreen />
    </CustomerOnly>
  );
}
