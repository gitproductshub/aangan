import { AdminOnly } from '../../_admin/AdminOnly';
import { TeamScreen } from '../../_admin/TeamScreen';

export default function TeamPage() {
  return (
    <AdminOnly section="team">
      <TeamScreen />
    </AdminOnly>
  );
}
