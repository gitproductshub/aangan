import { EnquiriesScreen } from '../../_enquiry/EnquiriesScreen';
import { CustomerOnly } from '../../_find/CustomerOnly';

/** The shops of vendors that a broker or a builder asked himself (Phase 8.9); customer and developer have them beside what else they asked. */
export default function AskedShopsPage() {
  return (
    <CustomerOnly only={['BROKER', 'BUILDER']} heads="OWNER">
      <EnquiriesScreen property={null} only="out" />
    </CustomerOnly>
  );
}
