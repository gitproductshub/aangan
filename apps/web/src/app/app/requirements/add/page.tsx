import { CustomerOnly } from '../../_find/CustomerOnly';
import { NeedForm } from '../../_help/NeedForm';

export default function AddRequirementPage() {
  return (
    <CustomerOnly developer>
      <NeedForm />
    </CustomerOnly>
  );
}
