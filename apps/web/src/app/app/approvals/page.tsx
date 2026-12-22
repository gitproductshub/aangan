import { AdminOnly } from '../_admin/AdminOnly';
import { ApprovalsScreen } from '../_admin/ApprovalsScreen';

export default function ApprovalsPage() {
  return (
    <AdminOnly section="approvals">
      <ApprovalsScreen />
    </AdminOnly>
  );
}
