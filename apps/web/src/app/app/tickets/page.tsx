import { one, type Query } from '../../../lib/query';
import { AdminOnly } from '../_admin/AdminOnly';
import { TicketsScreen } from '../_tickets/TicketsScreen';

/** `?add=1`: "Ticket" of the Plus. */
export default async function TicketsPage({ searchParams }: { searchParams: Query }) {
  const add = one((await searchParams).add) === '1';
  return (
    <AdminOnly section="tickets" right="tickets.work">
      <TicketsScreen key={String(add)} add={add} />
    </AdminOnly>
  );
}
