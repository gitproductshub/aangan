import { one, type Query } from '../../../../lib/query';
import { EnquiryPageOf } from '../../PanelPages';

/** `?visit=1`: a builder's team goes straight to the day of the visit. */
export default async function OneEnquiryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Query }) {
  const { id } = await params;
  return <EnquiryPageOf key={id} id={id} plan={one((await searchParams).visit) === '1'} />;
}
