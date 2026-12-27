import { EditLand } from '../../../_developer/LandForm';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default async function EditLandPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="DEVELOPER">
      <EditLand key={id} id={id} />
    </CustomerOnly>
  );
}
