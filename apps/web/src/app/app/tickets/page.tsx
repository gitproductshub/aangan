import { AdminOnly } from '../_admin/AdminOnly';
import { TicketsScreen } from '../_tickets/TicketsScreen';

export default function TicketsPage() {
  return (
    <AdminOnly section="tickets" right="tickets.work">
      <TicketsScreen />
    </AdminOnly>
  );
}
