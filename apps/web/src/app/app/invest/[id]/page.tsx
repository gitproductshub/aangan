import { CustomerOnly } from '../../_find/CustomerOnly';
import { ASKERS } from '../../_locker/locker-types';
import { AskPartner } from '../../_partner/AskPartner';

export default async function InvestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={[...ASKERS]}>
      <AskPartner key={id} kind="INVEST" id={id} />
    </CustomerOnly>
  );
}
