import { AddForOwner } from '../../_agreement/AddForOwner';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default async function AddForOwnerPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return (
    <CustomerOnly broker>
      <AddForOwner key={code} code={code} />
    </CustomerOnly>
  );
}
