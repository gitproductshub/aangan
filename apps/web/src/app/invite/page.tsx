import { tab } from '../../lib/texts.server';
import { InviteScreen } from './InviteScreen';

export const generateMetadata = tab('Aangan · Invite', { robots: { index: false } });

// Demo invite of Super Admin (P1 Demo): the link opens it with the code, or the person types the code here.
export default function InvitePage() {
  return <InviteScreen />;
}
