import { AdminOnly } from '../../../_admin/AdminOnly';
import { AddFor } from '../../../_care/AddFor';

/** Staff put in a property for this member (Phase 9.7). */
export default async function AddForMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AdminOnly section="members" right="listings.edit">
      <AddFor key={id} id={id} />
    </AdminOnly>
  );
}
