import { type ListingField, listingDetails, type ListingKind, listingMore } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import styles from './Property.module.css';
import { depositOf, factsOf, type ListingFull, photosOf, placeOf, priceOf, rateText, titleOf, typeIcon } from './property-types';
import { PIN } from '../_admin/MemberRows';

/** What everybody may read; the survey number stands with the address. */
const askedOf = (kind: ListingKind): ListingField[] => ['size', ...listingDetails(kind).filter((field) => field !== 'survey'), ...listingMore(kind)];

/** The picture of a property: its first photo; without photos its kind. */
export function Picture({ listing, big = false }: { listing: Pick<ListingFull, 'typeId' | 'form' | 'cover'>; big?: boolean }) {
  if (listing.cover) return <img src={listing.cover} alt="" loading="lazy" className={big ? `${styles.photo} ${styles.pictureBig}` : styles.photo} />;
  return (
    <span className={big ? `${styles.picture} ${styles.pictureBig}` : styles.picture} aria-hidden="true">
      <Icon path={typeIcon(listing.typeId, listing.form)} size={big ? 64 : 38} strokeWidth={1.4} />
    </span>
  );
}

/** Beside the steps on a computer: how the property looks so far. */
export function Preview({ listing }: { listing: ListingFull | null }) {
  const { messages, locale } = usePreferences();
  const t = messages.property;
  const rate = listing ? (rateText(listing, t) ?? depositOf(listing, t)) : null;
  const place = listing ? placeOf(listing, locale) : '';
  const picture = listing ? { ...listing, cover: photosOf(listing)[0]?.small ?? null } : { typeId: null, form: null, cover: null };
  return (
    <section className={styles.card} aria-label={t.soFar}>
      <Picture listing={picture} big />
      <div className={styles.previewBody}>
        <p className={styles.soFar}>{t.soFar}</p>
        <p className={styles.title}>{listing ? titleOf(listing, t, locale) : t.nothingYet}</p>
        {listing?.price ? (
          <p className={styles.price}>
            {priceOf(listing, messages)}
            {rate ? <small>{rate}</small> : null}
          </p>
        ) : null}
        {place ? (
          <p className={styles.place}>
            <Icon path={PIN} size={15} />
            {place}
          </p>
        ) : null}
        {listing ? <Facts listing={listing} /> : null}
      </div>
    </section>
  );
}

export function Facts({ listing }: { listing: ListingFull }) {
  const t = usePreferences().messages.property;
  const facts = factsOf(listing, askedOf(listing), t);
  if (facts.length === 0) return null;
  return (
    <dl className={styles.facts}>
      {facts.map((f) => (
        <div key={f.field} className={f.field === 'amenities' || f.field === 'school' || f.field === 'hospital' ? styles.long : undefined}>
          <dt>{f.label}</dt>
          <dd>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}
