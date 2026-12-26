import { CustomerOnly } from '../../../_find/CustomerOnly';
import { UnitsScreen } from '../../../_projects/UnitsScreen';

export default async function UnitsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BUILDER">
      <UnitsScreen key={id} id={id} />
    </CustomerOnly>
  );
}
