import { CustomerOnly } from '../../../_find/CustomerOnly';
import { EditProject } from '../../../_projects/EditProject';

export default async function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={['BUILDER', 'DEVELOPER']} heads="MANAGER">
      <EditProject key={id} id={id} />
    </CustomerOnly>
  );
}
