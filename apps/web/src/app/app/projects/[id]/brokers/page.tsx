import { ShareProject } from '../../../_agreement/ShareProject';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default async function ShareProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={['BUILDER', 'DEVELOPER']} heads="OWNER">
      <ShareProject key={id} id={id} />
    </CustomerOnly>
  );
}
