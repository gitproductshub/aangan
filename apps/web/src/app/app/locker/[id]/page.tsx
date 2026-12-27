import { CustomerOnly } from '../../_find/CustomerOnly';
import { AskPapers } from '../../_locker/AskPapers';
import { ASKERS } from '../../_locker/locker-types';

export default async function AskPapersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={[...ASKERS]}>
      <AskPapers key={id} id={id} />
    </CustomerOnly>
  );
}
