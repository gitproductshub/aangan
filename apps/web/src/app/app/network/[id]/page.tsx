import { CustomerOnly } from '../../_find/CustomerOnly';
import { NetworkOne } from '../../_network/NetworkOne';

export default async function NetworkOnePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BROKER">
      <NetworkOne key={id} id={id} />
    </CustomerOnly>
  );
}
