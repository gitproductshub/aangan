import { AdminOnly } from '../../../_admin/AdminOnly';
import { StaffRoleScreen } from '../../../_admin/StaffRoleScreen';

export default async function StaffRolePage({ params }: { params: Promise<{ role: string }> }) {
  return (
    <AdminOnly section="staff">
      <StaffRoleScreen id={(await params).role} />
    </AdminOnly>
  );
}
