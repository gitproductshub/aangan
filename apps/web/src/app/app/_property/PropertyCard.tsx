import { Badge } from '../../../components/Chip';
import { usePreferences } from '../../../components/PreferencesProvider';
import { PropertyTile } from '../../../components/property/PropertyTile';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { DeleteDraft } from './DeleteDraft';
import { headOf, type ListingLine, STATUS_TONE, wordsFor } from './property-types';

/** One property of the member: the card of the website, with how it stands on its photo, and the bin of a draft. */
export function PropertyCard({ listing, onGone }: { listing: ListingLine; onGone: () => Promise<void> }) {
  const { messages, locale } = usePreferences();
  const t = wordsFor(messages.property, listing);
  const { helping, status } = listing;
  const unsent = status === 'DRAFT' && listing.complete && !helping;
  const state = helping ? fill(messages.agreement.draft[helping.state === 'SENT' ? 'waits' : 'forWho'], { n: helping.name }) : unsent ? t.limit.chip : t.status[status];
  return (
    <PropertyTile
      line={{ ...listing, sold: status === 'SOLD' }}
      href={`/app/listings/${listing.id}`}
      state={status === 'SOLD' ? null : <Badge tone={unsent ? 'warn' : STATUS_TONE[status]}>{state}</Badge>}
      // A broker sees at once whose it is.
      pill={listing.byBroker && listing.whose ? (listing.ownerName ? fill(t.source.of, { n: listing.ownerName }) : t.source[listing.whose][0]) : undefined}
      note={fill(t.changedOn, { d: dateText(listing.updatedAt) })}
      corner={status === 'DRAFT' && helping?.state !== 'SENT' ? <DeleteDraft id={listing.id} name={headOf(listing, messages, locale)} onGone={onGone} /> : null}
    />
  );
}
