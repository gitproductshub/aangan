import { FilesScreen } from '../../_diary/FilesScreen';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default function DiaryFilesPage() {
  return (
    <CustomerOnly only="BROKER">
      <FilesScreen />
    </CustomerOnly>
  );
}
