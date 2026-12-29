import { AdminOnly } from '../../_admin/AdminOnly';
import { ComplaintPage } from '../../_complaints/ComplaintPage';

export default async function OneComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AdminOnly section="tickets" right="complaints.work">
      <ComplaintPage key={id} id={id} />
    </AdminOnly>
  );
}
