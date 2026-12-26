import { CustomerForm } from '../../_customers/CustomerForm';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default function AddCustomerPage() {
  return (
    <CustomerOnly only="BROKER">
      <CustomerForm />
    </CustomerOnly>
  );
}
