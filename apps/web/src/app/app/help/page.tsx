import { HelpPage } from '../_support/HelpPage';
import { MembersOnly } from '../_support/MembersOnly';

export default function Page() {
  return (
    <MembersOnly>
      <HelpPage />
    </MembersOnly>
  );
}
