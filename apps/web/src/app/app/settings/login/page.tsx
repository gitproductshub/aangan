import { AdminOnly } from '../../_admin/AdminOnly';
import { LoginSettings } from '../../_admin/LoginSettings';

export default function LoginSettingsPage() {
  return (
    <AdminOnly section="login">
      <LoginSettings />
    </AdminOnly>
  );
}
