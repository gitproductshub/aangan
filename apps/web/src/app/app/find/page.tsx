import { one, type Query } from '../../../lib/query';
import { CustomerOnly } from '../_find/CustomerOnly';
import { FindScreen } from '../_find/FindScreen';

/** `?for=RENT`: "Take on rent" of Home. */
export default async function FindPage({ searchParams }: { searchParams: Query }) {
  const purpose = one((await searchParams).for) === 'RENT' ? 'RENT' : 'SELL';
  return (
    <CustomerOnly developer>
      <FindScreen purpose={purpose} />
    </CustomerOnly>
  );
}
