import { NotesScreen } from '../_diary/NotesScreen';
import { CustomerOnly } from '../_find/CustomerOnly';

export default function DiaryPage() {
  return (
    <CustomerOnly only="BROKER">
      <NotesScreen />
    </CustomerOnly>
  );
}
