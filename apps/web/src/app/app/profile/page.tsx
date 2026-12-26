import { MyProfile } from '../_broker/MyProfile';
import { CustomerOnly } from '../_find/CustomerOnly';

export default function ProfilePage() {
  return (
    <CustomerOnly only="BROKER">
      <MyProfile />
    </CustomerOnly>
  );
}
