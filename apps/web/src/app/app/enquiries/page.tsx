import { one, type Query } from '../../../lib/query';
import { EnquiriesPageOf } from '../PanelPages';

/** `?property=`: only the enquiries for this property of the member; `?side=out`: what he asked himself; `?for=visit`: a builder's team chooses whom to show a project; `?show=free`: only the customers of the company that nobody looks after yet; `?of=investors` or `owners`: a developer (Phase 7.7). */
export default async function EnquiriesPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  return <EnquiriesPageOf property={one(query.property) || null} asked={one(query.side) === 'out'} forVisit={one(query.for) === 'visit'} free={one(query.show) === 'free'} of={one(query.of)} />;
}
