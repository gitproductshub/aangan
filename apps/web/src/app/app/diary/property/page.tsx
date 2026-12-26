import { PropertyListScreen } from '../../_diary/PropertyListScreen';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default function DiaryPropertyPage() {
  return (
    <CustomerOnly only="BROKER">
      <PropertyListScreen />
    </CustomerOnly>
  );
}
