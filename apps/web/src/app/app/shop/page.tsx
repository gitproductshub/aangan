import { CustomerOnly } from '../_find/CustomerOnly';
import { MyShop } from '../_vendor/MyShop';

export default function ShopPage() {
  return (
    <CustomerOnly only="VENDOR">
      <MyShop />
    </CustomerOnly>
  );
}
