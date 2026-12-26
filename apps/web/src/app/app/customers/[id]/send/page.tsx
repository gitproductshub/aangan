import { SendNeed } from '../../../_customers/SendNeed';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default async function SendNeedPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BROKER">
      <SendNeed key={id} id={id} />
    </CustomerOnly>
  );
}
