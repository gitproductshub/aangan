import { one, type Query } from '../../../lib/query';
import { EnquiriesPageOf } from '../PanelPages';

/** `?property=`: only the enquiries for this property of the member; `?side=out`: what he asked himself. */
export default async function EnquiriesPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  return <EnquiriesPageOf property={one(query.property) || null} asked={one(query.side) === 'out'} />;
}
