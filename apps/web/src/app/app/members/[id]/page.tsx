import { AdminOnly } from '../../_admin/AdminOnly';
import { MemberScreen } from '../../_admin/MemberScreen';

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AdminOnly section="members">
      <MemberScreen key={id} id={id} />
    </AdminOnly>
  );
}
