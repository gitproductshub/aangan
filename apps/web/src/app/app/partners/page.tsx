import { CustomerOnly } from '../_find/CustomerOnly';
import { ASKERS } from '../_locker/locker-types';
import { MyAsks } from '../_partner/MyAsks';

export default function PartnersPage() {
  return (
    <CustomerOnly only={[...ASKERS]}>
      <MyAsks />
    </CustomerOnly>
  );
}
