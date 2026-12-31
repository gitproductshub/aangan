import { AdminOnly } from '../_admin/AdminOnly';
import { FeaturedScreen } from '../_admin/FeaturedScreen';

export default function FeaturedPage() {
  return (
    <AdminOnly section="featured">
      <FeaturedScreen />
    </AdminOnly>
  );
}
