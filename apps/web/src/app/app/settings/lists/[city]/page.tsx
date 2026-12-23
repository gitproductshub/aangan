import { AdminOnly } from '../../../_admin/AdminOnly';
import { AreasScreen } from '../../../_admin/ListsScreen';

export default async function AreasPage({ params }: { params: Promise<{ city: string }> }) {
  return (
    <AdminOnly section="lists">
      <AreasScreen city={(await params).city} />
    </AdminOnly>
  );
}
