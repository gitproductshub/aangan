import { ContactsScreen } from '../../_diary/ContactsScreen';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default function DiaryContactsPage() {
  return (
    <CustomerOnly only="BROKER">
      <ContactsScreen />
    </CustomerOnly>
  );
}
