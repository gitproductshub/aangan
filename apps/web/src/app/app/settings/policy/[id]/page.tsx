import { AdminOnly } from '../../../_admin/AdminOnly';
import { PolicyVersionScreen } from '../../../_admin/PolicyVersionScreen';

export default async function PolicyVersionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AdminOnly section="policy">
      <PolicyVersionScreen key={id} id={id} />
    </AdminOnly>
  );
}
