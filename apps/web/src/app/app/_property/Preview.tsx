import { type ListingField, LISTING_DETAILS, LISTING_MORE, type PropertyForm } from '@aangan/validation';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import styles from './Property.module.css';
import { factsOf, type ListingFull, placeOf, priceOf, rateText, titleOf, typeIcon } from './property-types';
import { PIN } from '../_admin/MemberRows';

const askedOf = (form: PropertyForm | null): ListingField[] => ['size', ...LISTING_DETAILS[form ?? 'OTHER'], ...LISTING_MORE[form ?? 'OTHER']];

/** The picture place of a property: its kind until photos come (Phase 3.3). */
export function Picture({ listing, big = false }: { listing: Pick<ListingFull, 'typeId' | 'form'>; big?: boolean }) {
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
  const rate = listing ? rateText(listing, t) : null;
  const place = listing ? placeOf(listing, locale) : '';
  return (
    <section className={styles.card} aria-label={t.soFar}>
      <Picture listing={listing ?? { typeId: null, form: null }} big />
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

export function Facts({ listing, only }: { listing: ListingFull; only?: readonly ListingField[] }) {
  const t = usePreferences().messages.property;
  const facts = factsOf(listing, only ?? askedOf(listing.form), t);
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
