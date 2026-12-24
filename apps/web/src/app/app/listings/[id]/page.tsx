import { PropertyScreen } from '../../_property/PropertyScreen';

export default async function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PropertyScreen key={id} id={id} />;
}
