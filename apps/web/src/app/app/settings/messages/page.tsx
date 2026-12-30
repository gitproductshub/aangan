import { MESSAGES } from '../../../../i18n/messages';
import { changedNow } from '../../../../lib/texts.server';
import { AdminOnly } from '../../_admin/AdminOnly';
import { MessagesScreen } from '../../_admin/MessagesScreen';
import { ownText, WHATSAPP_TEXTS } from '../../_admin/own-texts';

export default async function MessagesPage() {
  const changed = await changedNow();
  return (
    <AdminOnly section="settings">
      <MessagesScreen whatsapp={Object.fromEntries(Object.values(WHATSAPP_TEXTS).flat().map(([, key]) => [key, ownText(MESSAGES, changed, key)]))} />
    </AdminOnly>
  );
}
