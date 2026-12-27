import { CustomerOnly } from '../../../../_find/CustomerOnly';
import { AddUnits } from '../../../../_projects/AddUnits';

export default async function AddUnitsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={['BUILDER', 'DEVELOPER']} heads="MANAGER">
      <AddUnits key={id} id={id} />
    </CustomerOnly>
  );
}
