import { one, type Query } from '../../../lib/query';
import { EnquiriesPageOf } from '../PanelPages';

/** `?property=`: only the enquiries for this property of the member. */
export default async function EnquiriesPage({ searchParams }: { searchParams: Query }) {
  const property = one((await searchParams).property) ?? null;
  return <EnquiriesPageOf property={property} />;
}
