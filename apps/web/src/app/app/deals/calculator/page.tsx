import { Calculator } from '../../_deals/Calculator';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default function CalculatorPage() {
  return (
    <CustomerOnly only="BROKER">
      <Calculator />
    </CustomerOnly>
  );
}
