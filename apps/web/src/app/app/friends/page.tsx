import { CustomerOnly } from '../_find/CustomerOnly';
import { FriendsScreen } from '../_help/FriendsScreen';

export default function FriendsPage() {
  return (
    <CustomerOnly broker>
      <FriendsScreen />
    </CustomerOnly>
  );
}
