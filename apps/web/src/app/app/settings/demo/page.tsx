import { AdminOnly } from '../../_admin/AdminOnly';
import { DemoScreen } from '../../_admin/DemoScreen';

export default function DemoPage() {
  return (
    <AdminOnly section="demo">
      <DemoScreen />
    </AdminOnly>
  );
}
