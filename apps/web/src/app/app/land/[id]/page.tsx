import { LandPage } from '../../_developer/LandPage';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default async function OneLandPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="DEVELOPER">
      <LandPage key={id} id={id} />
    </CustomerOnly>
  );
}
