import { CustomerOnly } from '../_find/CustomerOnly';
import { MyDoors } from '../_locker/MyDoors';
import { ASKERS } from '../_locker/locker-types';

export default function LockerPage() {
  return (
    <CustomerOnly only={[...ASKERS]}>
      <MyDoors />
    </CustomerOnly>
  );
}
