import { AdminOnly } from '../../_admin/AdminOnly';
import { WordsOfApp } from '../../_admin/WordsOfApp';

export default function TextsPage() {
  return (
    <AdminOnly section="settings">
      <WordsOfApp />
    </AdminOnly>
  );
}
