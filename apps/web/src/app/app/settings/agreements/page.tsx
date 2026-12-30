import { AdminOnly } from '../../_admin/AdminOnly';
import { AgreementRules } from '../../_admin/AgreementRules';

export default function AgreementRulesPage() {
  return (
    <AdminOnly section="agreements">
      <AgreementRules />
    </AdminOnly>
  );
}
