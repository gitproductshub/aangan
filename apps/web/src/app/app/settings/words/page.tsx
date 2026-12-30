import { AdminOnly } from '../../_admin/AdminOnly';
import { BannedWords } from '../../_admin/BannedWords';

export default function WordsPage() {
  return (
    <AdminOnly section="settings">
      <BannedWords />
    </AdminOnly>
  );
}
