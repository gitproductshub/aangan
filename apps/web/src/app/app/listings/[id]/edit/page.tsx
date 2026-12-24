import { EditProperty } from '../../../_property/EditProperty';

export default async function EditPropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditProperty key={id} id={id} />;
}
