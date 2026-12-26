import { DealPage } from '../../_deals/DealPage';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default async function OneDealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BROKER">
      <DealPage key={id} id={id} />
    </CustomerOnly>
  );
}
