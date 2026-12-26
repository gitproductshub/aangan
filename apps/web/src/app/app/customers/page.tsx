import { one, type Query } from '../../../lib/query';
import { CustomersScreen } from '../_customers/CustomersScreen';
import { CustomerOnly } from '../_find/CustomerOnly';

/** `?due=1`: today's calls; `?for=visit`: choose whom to show a property. */
export default async function CustomersPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const [due, forVisit] = [one(query.due) === '1', one(query.for) === 'visit'];
  return (
    <CustomerOnly only="BROKER">
      <CustomersScreen key={`${due} ${forVisit}`} due={due} forVisit={forVisit} />
    </CustomerOnly>
  );
}
