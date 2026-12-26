import { one, type Query } from '../../../../lib/query';
import { AddDeal } from '../../_deals/AddDeal';
import { CustomerOnly } from '../../_find/CustomerOnly';

/** `?customer=`: started from the page of this customer. */
export default async function AddDealPage({ searchParams }: { searchParams: Query }) {
  const customer = one((await searchParams).customer) || null;
  return (
    <CustomerOnly only="BROKER">
      <AddDeal customerId={customer} />
    </CustomerOnly>
  );
}
