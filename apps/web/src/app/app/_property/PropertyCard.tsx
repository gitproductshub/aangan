import Link from 'next/link';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';
import { PIN } from '../_admin/MemberRows';
import styles from './Property.module.css';
import { Picture } from './Preview';
import { type ListingLine, placeOf, priceOf, sizeText, STATUS_TONE, titleOf, wordsFor } from './property-types';

/** One property of the member: picture left on a phone, on top on a computer; a tap opens its own page. */
export function PropertyCard({ listing }: { listing: ListingLine }) {
  const { messages, locale } = usePreferences();
  const t = wordsFor(messages.property, listing);
  const title = titleOf(listing, t, locale);
  const place = placeOf(listing, locale);
  const { helping } = listing;
  const unsent = listing.status === 'DRAFT' && listing.complete && !helping;
  const state = helping ? fill(messages.agreement.draft[helping.state === 'SENT' ? 'waits' : 'forWho'], { n: helping.name }) : unsent ? t.limit.chip : t.status[listing.status];
  return (
    <Link href={`/app/listings/${listing.id}`} className={`${styles.card} ${styles.item}`} aria-label={`${title}, ${state}`}>
      <Picture listing={listing} />
      <span className={styles.itemBody}>
        <Badge tone={unsent ? 'warn' : STATUS_TONE[listing.status]} className={styles.state}>
          {state}
        </Badge>
        <b className={styles.itemPrice}>{priceOf(listing, messages)}</b>
        <span className={styles.itemTitle}>{title}</span>
        <span className={styles.itemPlace}>
          <Icon path={PIN} size={14} />
          {place || t.noPlace}
        </span>
        <span className={styles.itemFoot}>
          {listing.size ? sizeText(listing.size, listing.unit, t) : fill(t.changedOn, { d: dateText(listing.updatedAt) })}
          <span className={styles.changeWord}>
            {messages.admin.view}
            <Icon path={ICON.chevronRight} size={15} strokeWidth={2.4} />
          </span>
        </span>
      </span>
    </Link>
  );
}
