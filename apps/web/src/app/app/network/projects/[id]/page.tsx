import { CustomerOnly } from '../../../_find/CustomerOnly';
import { NetworkProjectOne } from '../../../_network/NetworkProjectOne';

export default async function NetworkProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BROKER">
      <NetworkProjectOne key={id} id={id} />
    </CustomerOnly>
  );
}
