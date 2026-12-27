import { CustomerOnly } from '../../../_find/CustomerOnly';
import { SummaryPage } from '../../../_developer/SummaryPage';

export default async function ProjectSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only={['DEVELOPER']}>
      <SummaryPage key={id} id={id} />
    </CustomerOnly>
  );
}
