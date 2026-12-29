import { AdminOnly } from '../../_admin/AdminOnly';
import { TeamTicketPage } from '../../_tickets/TeamTicketPage';

export default async function OneTeamTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AdminOnly section="tickets" right="tickets.work">
      <TeamTicketPage id={id} />
    </AdminOnly>
  );
}
