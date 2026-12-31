import { CustomerOnly } from '../../_find/CustomerOnly';
import { PayPage } from '../../_plan/PayPage';

/** The bill of a plan (Phase 11.4): of the member himself, in a builder's company only of the owner. */
export default async function OneBillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={['CUSTOMER', 'BROKER', 'BUILDER', 'DEVELOPER', 'VENDOR']}>
      <PayPage key={id} id={id} />
    </CustomerOnly>
  );
}
