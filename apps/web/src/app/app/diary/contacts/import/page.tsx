import { ImportContacts } from '../../../_diary/ImportContacts';
import { CustomerOnly } from '../../../_find/CustomerOnly';

export default function ImportContactsPage() {
  return (
    <CustomerOnly only="BROKER">
      <ImportContacts />
    </CustomerOnly>
  );
}
