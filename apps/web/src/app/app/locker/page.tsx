import { AdminOnly } from '../_admin/AdminOnly';
import { CustomerOnly } from '../_find/CustomerOnly';
import { MyDoors } from '../_locker/MyDoors';
import { ASKERS } from '../_locker/locker-types';
import { PaperRoom } from '../_locker/PaperRoom';
import { StaffOr } from '../_staff/StaffOr';

/** Papers a member asked for; for staff with "Document locker" the papers of all projects (Phase 9.8). */
export default function LockerPage() {
  return (
    <StaffOr
      staff={
        <AdminOnly section="settings" right="verify.documents">
          <PaperRoom />
        </AdminOnly>
      }
    >
      <CustomerOnly only={[...ASKERS]}>
        <MyDoors />
      </CustomerOnly>
    </StaffOr>
  );
}
