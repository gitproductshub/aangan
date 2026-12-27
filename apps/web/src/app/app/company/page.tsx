import { MyCompany } from '../_builder/MyCompany';
import { CustomerOnly } from '../_find/CustomerOnly';

export default function CompanyPage() {
  return (
    <CustomerOnly only={['BUILDER', 'DEVELOPER']} heads="OWNER">
      <MyCompany />
    </CustomerOnly>
  );
}
