import { MembersOnly } from '../_support/MembersOnly';
import { MyTickets } from '../_support/MyTickets';

export default function MyTicketsPage() {
  return (
    <MembersOnly>
      <MyTickets />
    </MembersOnly>
  );
}
