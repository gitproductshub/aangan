import { MESSAGES } from '../../../../i18n/messages';
import { changedNow } from '../../../../lib/texts.server';
import { AdminOnly } from '../../_admin/AdminOnly';
import { ownText, WEBSITE } from '../../_admin/own-texts';
import { WebsiteScreen } from '../../_admin/WebsiteScreen';

export default async function WebsitePage() {
  const changed = await changedNow();
  return (
    <AdminOnly section="settings">
      <WebsiteScreen texts={Object.fromEntries(WEBSITE.flatMap(({ keys }) => keys).map((key) => [key, ownText(MESSAGES, changed, key)]))} />
    </AdminOnly>
  );
}
