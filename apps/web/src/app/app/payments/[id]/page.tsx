import { AdminOnly } from '../../_admin/AdminOnly';
import { OnePayment } from '../../_admin/OnePayment';

export default async function OnePaymentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <AdminOnly section="payments" right="finance.view">
      <OnePayment key={id} id={id} />
    </AdminOnly>
  );
}
