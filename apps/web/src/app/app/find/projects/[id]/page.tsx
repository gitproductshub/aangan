import { CustomerOnly } from '../../../_find/CustomerOnly';
import { FoundProject } from '../../../_find/FoundProject';

export default async function FoundProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly>
      <FoundProject key={id} id={id} />
    </CustomerOnly>
  );
}
