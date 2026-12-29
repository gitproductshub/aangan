import { AdminOnly } from '../../_admin/AdminOnly';
import { HelpContentScreen } from '../../_content/HelpContentScreen';

export default function HelpContentPage() {
  return (
    <AdminOnly section="settings" right="content.help">
      <HelpContentScreen />
    </AdminOnly>
  );
}
