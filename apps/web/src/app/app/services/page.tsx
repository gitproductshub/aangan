import { CustomerOnly } from '../_find/CustomerOnly';
import { ServicesScreen } from '../_vendor/ServicesScreen';

export default function ServicesPage() {
  return (
    <CustomerOnly only="VENDOR">
      <ServicesScreen />
    </CustomerOnly>
  );
}
