import { AdminOnly } from '../_admin/AdminOnly';
import { ComplaintsScreen } from '../_complaints/ComplaintsScreen';

export default function ComplaintsPage() {
  return (
    <AdminOnly section="tickets" right="complaints.work">
      <ComplaintsScreen />
    </AdminOnly>
  );
}
