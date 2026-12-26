import { ContactPage } from '../../../_diary/ContactPage';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default async function OneContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BROKER">
      <ContactPage key={id} id={id} />
    </CustomerOnly>
  );
}
