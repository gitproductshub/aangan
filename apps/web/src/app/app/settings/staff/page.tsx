import { AdminOnly } from '../../_admin/AdminOnly';
import { StaffScreen } from '../../_admin/StaffScreen';

export default async function StaffPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  return (
    <AdminOnly section="staff">
      <StaffScreen start={(await searchParams).tab === 'roles' ? 'roles' : 'people'} />
    </AdminOnly>
  );
}
