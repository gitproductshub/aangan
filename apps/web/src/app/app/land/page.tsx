import { LandsScreen } from '../_developer/LandsScreen';
import { CustomerOnly } from '../_find/CustomerOnly';

export default function LandsPage() {
  return (
    <CustomerOnly only="DEVELOPER">
      <LandsScreen />
    </CustomerOnly>
  );
}
