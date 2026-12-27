import { CustomerOnly } from '../_find/CustomerOnly';
import { SavedScreen } from '../_find/SavedScreen';

export default function SavedPage() {
  return (
    <CustomerOnly developer>
      <SavedScreen />
    </CustomerOnly>
  );
}
