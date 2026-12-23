import { AdminOnly } from '../../_admin/AdminOnly';
import { DemoScreen } from '../../_admin/DemoScreen';

export default async function DemoPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  return (
    <AdminOnly section="demo">
      <DemoScreen start={(await searchParams).tab === 'invites' ? 'invites' : 'members'} />
    </AdminOnly>
  );
}
