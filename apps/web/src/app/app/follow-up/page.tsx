import { AdminOnly } from '../_admin/AdminOnly';
import { FollowScreen } from '../_care/FollowScreen';

export default function FollowUpPage() {
  return (
    <AdminOnly section="members" right="outreach.work">
      <FollowScreen />
    </AdminOnly>
  );
}
