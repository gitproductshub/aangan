import { CustomerOnly } from '../../_find/CustomerOnly';
import { EditNeed } from '../../_help/NeedForm';

export default async function OneRequirementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly>
      <EditNeed key={id} id={id} />
    </CustomerOnly>
  );
}
