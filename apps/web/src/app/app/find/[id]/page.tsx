import { CustomerOnly } from '../../_find/CustomerOnly';
import { FoundPage } from '../../_find/FoundPage';

export default async function FoundPropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly developer>
      <FoundPage key={id} id={id} />
    </CustomerOnly>
  );
}
