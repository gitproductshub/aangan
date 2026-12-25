import { PropertyPageOf } from '../../PanelPages';

export default async function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PropertyPageOf key={id} id={id} />;
}
