import { MoneyPage } from '../../../_developer/MoneyPage';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default async function ProjectMoneyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={['DEVELOPER', 'SUPER_ADMIN']}>
      <MoneyPage key={id} id={id} />
    </CustomerOnly>
  );
}
