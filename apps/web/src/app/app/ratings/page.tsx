import { CustomerOnly } from '../_find/CustomerOnly';
import { Ratings } from '../_vendor/Ratings';

export default function RatingsPage() {
  return (
    <CustomerOnly only="VENDOR">
      <Ratings />
    </CustomerOnly>
  );
}
