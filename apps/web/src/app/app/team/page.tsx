import { TeamScreen } from '../_builder/TeamScreen';
import { CustomerOnly } from '../_find/CustomerOnly';

export default function TeamPage() {
  return (
    <CustomerOnly only="BUILDER" heads="MANAGER">
      <TeamScreen />
    </CustomerOnly>
  );
}
