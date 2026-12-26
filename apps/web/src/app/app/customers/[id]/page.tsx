import { one, type Query } from '../../../../lib/query';
import { CustomerPage } from '../../_customers/CustomerPage';
import { CustomerOnly } from '../../_find/CustomerOnly';

/** `?visit=1`: plan a visit at once. */
export default async function OneCustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Query }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  return (
    <CustomerOnly only="BROKER">
      <CustomerPage key={id} id={id} plan={one(query.visit) === '1'} />
    </CustomerOnly>
  );
}
