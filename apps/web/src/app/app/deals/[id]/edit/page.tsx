import { EditDeal } from '../../../_deals/DealPage';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default async function EditDealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BROKER">
      <EditDeal key={id} id={id} />
    </CustomerOnly>
  );
}
