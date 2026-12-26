import { CustomerOnly } from '../../../_find/CustomerOnly';
import { PutIn } from '../../../_network/PutIn';

export default async function PutInPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BROKER">
      <PutIn key={id} id={id} />
    </CustomerOnly>
  );
}
