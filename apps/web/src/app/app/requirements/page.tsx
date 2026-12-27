import { CustomerOnly } from '../_find/CustomerOnly';
import { NeedsScreen } from '../_help/NeedsScreen';

export default function RequirementsPage() {
  return (
    <CustomerOnly developer>
      <NeedsScreen />
    </CustomerOnly>
  );
}
