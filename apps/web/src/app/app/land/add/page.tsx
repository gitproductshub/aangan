import { LandForm } from '../../_developer/LandForm';
import { CustomerOnly } from '../../_find/CustomerOnly';

export default function AddLandPage() {
  return (
    <CustomerOnly only="DEVELOPER">
      <LandForm />
    </CustomerOnly>
  );
}
