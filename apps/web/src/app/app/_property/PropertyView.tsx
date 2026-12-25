'use client';

import type { ReactNode } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { rupees } from '../../../lib/money';
import { PIN } from '../_admin/MemberRows';
import { Gallery } from './Gallery';
import { MapOnTap } from './MapOnTap';
import media from './Media.module.css';
import { Papers } from './MediaStep';
import { PinMap } from './PinBox';
import styles from './Property.module.css';
import { depositOf, type ListingFull, photosOf, placeOf, priceOf, rateText, type Shown, titleOf, wordsFor } from './property-types';
import { Facts, Picture } from './Preview';

const LOCK = 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4';

/** What everybody sees of a property: photos, price, all answers, the video. `state` stands over its name. */
export function PropertyFacts({ listing, state }: { listing: Shown; state: ReactNode }) {
  const { messages, locale, lite } = usePreferences();
  const t = wordsFor(messages.property, listing);
  const rate = rateText(listing, t);
  const photos = photosOf(listing);
  const video = listing.files.find((f) => f.kind === 'VIDEO');
  return (
    <div className={styles.main}>
      <section className={styles.card} aria-label={titleOf(listing, t, locale)}>
        {photos.length > 0 ? <Gallery photos={photos} /> : <Picture listing={listing} big />}
        <div className={styles.screenBody}>
          {state}
          <h2 className={styles.screenTitle}>{titleOf(listing, t, locale)}</h2>
          <p className={styles.place}>
            <Icon path={PIN} size={16} />
            {placeOf(listing, locale) || t.noPlace}
          </p>
          <p className={styles.price}>
            {priceOf(listing, messages)}
            {listing.price ? <small>{[listing.purpose === 'SELL' ? rupees(listing.price) : null, rate, depositOf(listing, t)].filter(Boolean).join('  ·  ')}</small> : null}
          </p>
          {listing.negotiating ? (
            <Badge tone="info" className={styles.talks}>
              {t.deal.talksChip}
            </Badge>
          ) : null}
        </div>
      </section>
      <section className={`${styles.card} ${styles.part} ${styles.aboutCard}`}>
        <h3 className={styles.partTitle}>{t.about}</h3>
        <Facts listing={listing} />
        {listing.description ? <p className={styles.words}>{listing.description}</p> : null}
      </section>
      {video ? (
        <section className={`${styles.card} ${styles.part} ${styles.showCard}`}>
          <h3 className={styles.partTitle}>{t.files.video}</h3>
          <video src={video.url} controls playsInline preload={lite ? 'none' : 'metadata'} className={media.video} aria-label={t.files.video} />
        </section>
      ) : null}
    </div>
  );
}

/** Everything about one property, for its owner and for Super Admin; `side` = what can be done with it. */
export function PropertyView({ listing, state, side }: { listing: ListingFull; state: ReactNode; side: ReactNode }) {
  const t = wordsFor(usePreferences().messages.property, listing);
  const papers = listing.files.filter((f) => f.kind === 'PDF');
  return (
    <div className={styles.screen}>
      <PropertyFacts listing={listing} state={state} />
      <div className={styles.side}>
        {side}
        {papers.length > 0 ? (
          <section className={`${styles.card} ${styles.part} ${styles.showCard}`}>
            <h3 className={styles.partTitle}>{t.files.papers}</h3>
            <Papers list={papers} />
            <p className={styles.private}>
              <Icon path={LOCK} size={15} />
              {t.files.papersHelp}
            </p>
          </section>
        ) : null}
        {listing.address || listing.pin || listing.survey ? (
          <section className={`${styles.card} ${styles.part} ${styles.lastCard}`}>
            <h3 className={styles.partTitle}>{listing.address ? t.fields.address : listing.survey ? t.fields.survey : t.map.title}</h3>
            {listing.address ? <p className={styles.nowText}>{listing.address}</p> : null}
            {listing.survey ? <p className={styles.nowText}>{listing.address ? `${t.fields.survey}: ${listing.survey}` : listing.survey}</p> : null}
            {listing.pin ? (
              <>
                <MapOnTap>
                  <PinMap pin={listing.pin} />
                </MapOnTap>
                <a className={styles.toMaps} href={`https://www.google.com/maps/search/?api=1&query=${listing.pin.lat},${listing.pin.lng}`} target="_blank" rel="noreferrer">
                  {t.map.google}
                  <Icon path={ICON.chevronRight} size={16} strokeWidth={2.4} />
                </a>
              </>
            ) : null}
            <p className={styles.private}>
              <Icon path={LOCK} size={15} />
              {t.addressHelp}
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** One button of the card at the side. */
export function Act({ icon, text, first, red, disabled, onClick }: { icon: string; text: string; first?: boolean; red?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={[styles.act, first && styles.first, red && styles.red].filter(Boolean).join(' ')} disabled={disabled} onClick={onClick}>
      <Icon path={icon} size={18} strokeWidth={1.9} />
      {text}
    </button>
  );
}
