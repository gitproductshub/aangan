import { changedNow, ourTexts } from '../../../../lib/texts.server';
import { AdminOnly } from '../../_admin/AdminOnly';
import { ownText, WEBSITE } from '../../_admin/own-texts';
import { WebsiteScreen } from '../../_admin/WebsiteScreen';

export default async function WebsitePage() {
  const changed = await changedNow();
  const ours = await ourTexts();
  return (
    <AdminOnly section="settings">
      <WebsiteScreen texts={Object.fromEntries(WEBSITE.flatMap(({ keys }) => keys).map((key) => [key, ownText(ours, changed, key)]))} />
    </AdminOnly>
  );
}
