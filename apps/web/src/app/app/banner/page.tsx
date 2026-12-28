import { AdminOnly } from '../_admin/AdminOnly';
import { BannersScreen } from '../_admin/BannersScreen';

export default function BannerPage() {
  return (
    <AdminOnly section="banner">
      <BannersScreen />
    </AdminOnly>
  );
}
