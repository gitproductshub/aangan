import { GiveWork } from '../../../_works/GiveWork';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default async function GiveWorkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={['BUILDER', 'DEVELOPER']} heads="OWNER">
      <GiveWork key={id} id={id} />
    </CustomerOnly>
  );
}
