import { CustomerOnly } from '../_find/CustomerOnly';
import { HelpScreen } from '../_help/HelpScreen';

export default function HelpPage() {
  return (
    <CustomerOnly>
      <HelpScreen />
    </CustomerOnly>
  );
}
