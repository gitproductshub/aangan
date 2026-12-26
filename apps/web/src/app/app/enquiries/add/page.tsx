import { CustomerOnly } from '../../_find/CustomerOnly';
import { LeadForm } from '../../_leads/LeadForm';

export default function AddLeadPage() {
  return (
    <CustomerOnly only="BUILDER">
      <LeadForm />
    </CustomerOnly>
  );
}
