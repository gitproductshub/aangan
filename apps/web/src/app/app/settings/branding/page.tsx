import type { InThree } from '@aangan/validation';
import type { Messages } from '../../../../i18n/messages';
import { MESSAGES } from '../../../../i18n/messages';
import { withChanges } from '../../../../lib/changed-texts';
import { changedNow } from '../../../../lib/texts.server';
import { AdminOnly } from '../../_admin/AdminOnly';
import { BrandingScreen } from '../../_admin/BrandingScreen';

export default async function BrandingPage() {
  const changed = await changedNow();
  // What stands there without a branding, with our own name in it: the page puts the name of the preview in its place.
  const words = { en: withChanges(MESSAGES.en, changed.en), hi: withChanges(MESSAGES.hi, changed.hi), gu: withChanges(MESSAGES.gu, changed.gu) };
  const of = (read: (m: Messages) => string | undefined): InThree => ({ en: read(words.en) ?? '', hi: read(words.hi) ?? '', gu: read(words.gu) ?? '' });
  return (
    <AdminOnly section="settings">
      <BrandingScreen standard={{ footer: of((m) => m.site.footerLine), title: of((m) => m.site.google.home[0]), about: of((m) => m.site.google.home[1]) }} />
    </AdminOnly>
  );
}
