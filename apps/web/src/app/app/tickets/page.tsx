import { one, type Query } from '../../../lib/query';
import { AdminOnly } from '../_admin/AdminOnly';
import { TicketsScreen } from '../_tickets/TicketsScreen';

/** `?add=1`: "Ticket" of the Plus. `?show=FREE`: the tab a card on Home asks for. */
export default async function TicketsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const add = one(query.add) === '1';
  const show = (['FREE', 'MINE', 'ALL'] as const).find((view) => view === one(query.show));
  return (
    <AdminOnly section="tickets" right="tickets.work">
      <TicketsScreen key={`${add}${show}`} add={add} show={show} />
    </AdminOnly>
  );
}
