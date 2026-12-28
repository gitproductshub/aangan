import { GiveToBroker } from '../../_agreement/GiveToBroker';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default async function GiveToBrokerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly broker developer>
      <GiveToBroker key={id} id={id} />
    </CustomerOnly>
  );
}
