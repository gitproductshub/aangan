import { AdminOnly } from '../../_admin/AdminOnly';
import { NewsSwitches } from '../../_admin/NewsSwitches';

export default function NewsSwitchesPage() {
  return (
    <AdminOnly section="news">
      <NewsSwitches />
    </AdminOnly>
  );
}
