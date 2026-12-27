import { CustomerOnly } from '../../../_find/CustomerOnly';
import { PartnerOne } from '../../../_partner/PartnerOne';

export default async function OnePartnerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={['DEVELOPER']}>
      <PartnerOne key={id} id={id} />
    </CustomerOnly>
  );
}
