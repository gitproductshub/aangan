import { tab } from '../../lib/texts.server';
import { PolicyPage } from "../legal/PolicyPage";

export const generateMetadata = tab('Aangan · Terms & Conditions');

export default function Page() {
  return <PolicyPage kind="terms" />;
}
