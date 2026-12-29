import { MembersOnly } from '../../_support/MembersOnly';
import { TicketPage } from '../../_support/TicketPage';

export default async function OneTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <MembersOnly>
      <TicketPage id={id} />
    </MembersOnly>
  );
}
