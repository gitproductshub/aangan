import { PrivatePage } from '../../../_diary/PrivatePage';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default async function OnePrivatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BROKER">
      <PrivatePage key={id} id={id} />
    </CustomerOnly>
  );
}
