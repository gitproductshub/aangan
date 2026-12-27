import { CustomerOnly } from '../../../_find/CustomerOnly';
import { LockerPage } from '../../../_locker/LockerPage';

export default async function ProjectLockerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={['DEVELOPER', 'SUPER_ADMIN']}>
      <LockerPage key={id} id={id} />
    </CustomerOnly>
  );
}
