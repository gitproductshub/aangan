import { EnquiryPage } from '../../../_enquiry/EnquiryPage';
import { CustomerOnly } from '../../../_find/CustomerOnly';

/** One enquiry of a developer about land: for the land he sells, or for land he wants (Phase 7.8). */
export default async function OneLandEnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="DEVELOPER">
      <EnquiryPage key={id} id={id} />
    </CustomerOnly>
  );
}
