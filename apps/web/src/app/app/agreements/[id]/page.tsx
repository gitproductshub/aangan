import { RecordScreen } from '../../_admin/RecordScreen';
import { AgreementPage } from '../../_agreement/AgreementPage';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default async function OneAgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly broker builder vendor developer admin={<RecordScreen key={id} id={id} />}>
      <AgreementPage key={id} id={id} />
    </CustomerOnly>
  );
}
