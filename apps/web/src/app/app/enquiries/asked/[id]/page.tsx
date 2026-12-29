import { EnquiryPage } from '../../../_enquiry/EnquiryPage';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default async function AskedShopPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={['BROKER', 'BUILDER']} heads="OWNER">
      <EnquiryPage key={id} id={id} />
    </CustomerOnly>
  );
}
