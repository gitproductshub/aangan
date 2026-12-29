import { AdminOnly } from '../../../_admin/AdminOnly';
import { CorrectProperty } from '../../../_property/CorrectProperty';

/** Staff put something right in the property of a member (Phase 9.7). */
export default async function CorrectPropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AdminOnly section="listings" right="listings.edit">
      <CorrectProperty key={id} id={id} />
    </AdminOnly>
  );
}
