import { AdminOnly } from '../_admin/AdminOnly';
import { MembersScreen } from '../_admin/MembersScreen';

export default function MembersPage() {
  return (
    <AdminOnly section="members">
      <MembersScreen />
    </AdminOnly>
  );
}
