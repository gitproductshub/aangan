import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { WHATSAPP } from '../_enquiry/ContactLinks';
import property from '../_property/Property.module.css';
import { type ListingLine, placeOf, priceOf, titleOf, wordsFor } from '../_property/property-types';

/** "Share on WhatsApp" (Common p4): what, how much, where, and the link. WhatsApp asks whom to send it to; the link opens after the login. */
export function ShareLink({ listing: l }: { listing: Pick<ListingLine, 'id' | 'purpose' | 'form' | 'type' | 'bhk' | 'price' | 'city' | 'area'> }) {
  const { messages, locale } = usePreferences();
  const t = messages.find;
  const words = fill(t.shareText, { w: [titleOf(l, wordsFor(messages.property, l), locale), priceOf(l, messages), placeOf(l, locale)].filter(Boolean).join(', ') });
  const link = `${typeof window === 'undefined' ? '' : window.location.origin}/app/find/${l.id}`;
  return (
    <a className={property.act} href={`https://wa.me/?text=${encodeURIComponent(`${words}\n${link}`)}`} target="_blank" rel="noopener noreferrer">
      <Icon path={WHATSAPP} size={19} strokeWidth={1.8} />
      {t.share}
    </a>
  );
}
