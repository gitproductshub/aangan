import { AdminOnly } from '../../_admin/AdminOnly';
import { DownloadScreen } from '../../_admin/DownloadScreen';

export default function DownloadPage() {
  return (
    <AdminOnly section="download">
      <DownloadScreen />
    </AdminOnly>
  );
}
