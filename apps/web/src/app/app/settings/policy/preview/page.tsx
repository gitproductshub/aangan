import { AdminOnly } from '../../../_admin/AdminOnly';
import { PolicyPreviewScreen } from '../../../_admin/PolicyPreviewScreen';

export default function PolicyPreviewPage() {
  return (
    <AdminOnly section="policy">
      <PolicyPreviewScreen />
    </AdminOnly>
  );
}
