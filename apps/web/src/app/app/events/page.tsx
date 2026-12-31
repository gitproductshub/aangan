import { AdminOnly } from '../_admin/AdminOnly';
import { EventsScreen } from '../_admin/EventsScreen';

export default function EventsPage() {
  return (
    <AdminOnly section="events">
      <EventsScreen />
    </AdminOnly>
  );
}
