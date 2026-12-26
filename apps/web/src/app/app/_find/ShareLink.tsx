import { type ReactNode, useSyncExternalStore } from 'react';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { WHATSAPP } from '../_enquiry/ContactLinks';
import property from '../_property/Property.module.css';
import { type ListingLine, placeOf, priceOf, titleOf, wordsFor } from '../_property/property-types';

const never = () => () => undefined;

/** "Share on WhatsApp" (Common p4): what, how much, where, and the link to the public page (Phase 4.4). WhatsApp asks whom to send it to. */
export function ShareLink({ listing: l, className, children }: { listing: Pick<ListingLine, 'id' | 'purpose' | 'form' | 'type' | 'bhk' | 'price' | 'city' | 'area'>; className?: string; children?: ReactNode }) {
  const { messages, locale } = usePreferences();
  const t = messages.find;
  const words = fill(t.shareText, { w: [titleOf(l, wordsFor(messages.property, l), locale), priceOf(l, messages), placeOf(l, locale)].filter(Boolean).join(', ') });
  // The website is written on the server first, which does not know under which address it is open.
  const origin = useSyncExternalStore(never, () => window.location.origin, () => '');
  const link = `${origin}/property/${l.id}`;
  return (
    <a className={className ?? property.act} href={`https://wa.me/?text=${encodeURIComponent(`${words}\n${link}`)}`} target="_blank" rel="noopener noreferrer">
      {children ?? (
        <>
          <Icon path={WHATSAPP} size={19} strokeWidth={1.8} />
          {t.share}
        </>
      )}
    </a>
  );
}
