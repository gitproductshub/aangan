import { AdminOnly } from '../../../_admin/AdminOnly';
import { AgreementLook } from '../../../_tickets/AgreementLook';

export default async function TicketAgreementPage({ params }: { params: Promise<{ id: string; ask: string }> }) {
  const { id, ask } = await params;
  return (
    <AdminOnly section="tickets" right="tickets.work">
      <AgreementLook key={ask} id={id} ask={ask} />
    </AdminOnly>
  );
}
