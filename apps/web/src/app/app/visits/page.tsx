import { CustomerOnly } from '../_find/CustomerOnly';
import { VisitsScreen } from '../_leads/VisitsScreen';

export default function VisitsPage() {
  return (
    <CustomerOnly only="BUILDER">
      <VisitsScreen />
    </CustomerOnly>
  );
}
