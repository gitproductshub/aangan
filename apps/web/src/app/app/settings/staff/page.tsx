import { AdminOnly } from '../../_admin/AdminOnly';
import { StaffScreen } from '../../_admin/StaffScreen';

/** `?tab=roles`: that tab. */
export default function StaffPage() {
  return (
    <AdminOnly section="staff">
      <StaffScreen />
    </AdminOnly>
  );
}
