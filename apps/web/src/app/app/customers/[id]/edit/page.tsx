import { EditCustomer } from '../../../_customers/CustomerPage';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BROKER">
      <EditCustomer key={id} id={id} />
    </CustomerOnly>
  );
}
