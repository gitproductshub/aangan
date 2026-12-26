import { EditPrivate } from '../../../../_diary/PrivateForm';
import { CustomerOnly } from '../../../../_find/CustomerOnly';

export default async function EditPrivatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <CustomerOnly only="BROKER">
      <EditPrivate key={id} id={id} />
    </CustomerOnly>
  );
}
