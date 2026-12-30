import { tab } from '../../lib/texts.server';
import { PolicyPage } from "../legal/PolicyPage";

export const generateMetadata = tab('Aangan · Privacy Policy');

export default function Page() {
  return <PolicyPage kind="privacy" />;
}
