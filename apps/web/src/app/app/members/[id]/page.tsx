import { AdminOnly } from '../../_admin/AdminOnly';
import { MemberScreen } from '../../_admin/MemberScreen';
import { CareMember } from '../../_care/CareMember';

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AdminOnly section="members" right="members.view" staff={<CareMember key={id} id={id} />}>
      <MemberScreen key={id} id={id} />
    </AdminOnly>
  );
}
