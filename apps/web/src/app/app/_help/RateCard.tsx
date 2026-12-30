'use client';

import { isReviewText, LIMITS, type RatingPoint, ratingPoints, type ShopRatingPoint } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Chip, ChipGroup } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { TextArea } from '../../../components/TextArea';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { STAR } from '../../../lib/page-icons';
import { useUnfinished } from '../../../lib/unfinished';
import type { EnquiryFull } from '../_enquiry/enquiry-types';
import property from '../_property/Property.module.css';
import styles from './Help.module.css';

const FIVE = [1, 2, 3, 4, 5];

/** Stars of an owner, from three ratings on. */
export function OwnerStars({ rating }: { rating: { stars: number; n: number } }) {
  const t = useMessages().help.rate;
  return (
    <p className={styles.stars}>
      <Icon path={STAR} size={16} />
      {fill(t.owner, { s: rating.stars, n: rating.n })}
    </p>
  );
}

/** Who asked an owner, or the shop of a vendor (P6; Phase 8.4), gives stars and says with a tap how it was (Common p3). His own words, only for a shop, are read by Aangan before anybody else sees them (Phase 10.10). */
export function RateCard({ enquiryId, shop = false, rating, onChanged }: { enquiryId: string; shop?: boolean; rating: EnquiryFull['rating']; onChanged: () => Promise<void> }) {
  const messages = useMessages();
  const t = messages.help.rate;
  const toast = useToast();
  // null = as it is saved.
  const [next, setNext] = useState<{ stars: number; points: RatingPoint[]; own: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { stars, points, own } = next ?? { stars: rating?.stars ?? 0, points: rating?.points ?? [], own: rating?.words ?? '' };
  const good = own.trim() === '' || isReviewText(own);
  const known = ratingPoints(stars, shop);
  const words = { ...t.points, ...(shop ? messages.site.vendors.points : {}) } as Record<RatingPoint | ShopRatingPoint, string>;
  const title = shop ? t.ofShop : t.title;
  useUnfinished(next !== null, 'page', { hold: busy });
  const save = async () => {
    setBusy(true);
    const res = await api(`/enquiries/${enquiryId}/rating`, { method: 'POST', body: { stars, points, ...(own.trim() && { words: own }) } });
    if (res.ok) await onChanged();
    setBusy(false);
    toast(res.ok ? t.saved : messages.help.wrong.FAIL);
    if (res.ok) setNext(null);
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-busy={busy}>
      <h3 className={property.partTitle}>{title}</h3>
      <div role="group" aria-label={title} className={styles.fiveStars}>
        {FIVE.map((n) => (
          <button key={n} type="button" aria-label={fill(t.star, { n })} aria-pressed={n === stars} data-on={n <= stars || undefined} disabled={busy} onClick={() => setNext({ stars: n, own, points: points.filter((p) => ratingPoints(n, shop).includes(p)) })}>
            <Icon path={STAR} size={30} strokeWidth={1.6} />
          </button>
        ))}
      </div>
      {stars > 0 ? (
        <ChipGroup label={t.which}>
          {known.map((p) => (
            <Chip key={p} selected={points.includes(p)} disabled={busy} className={styles.point} onClick={() => setNext({ stars, own, points: points.includes(p) ? points.filter((x) => x !== p) : [...points, p] })}>
              {words[p]}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}
      {shop && stars > 0 ? (
        <div className={styles.own}>
          <TextArea label={t.own} rows={3} maxLength={LIMITS.reviewWords} placeholder={t.ownPh} value={own} disabled={busy} error={good ? undefined : t.ownBad} help={t.ownSub} onChange={(e) => setNext({ stars, points, own: e.target.value })} />
        </div>
      ) : null}
      {rating?.state && !next ? <p className={styles.wordsState}>{fill(t.state[rating.state], { r: rating.reason ?? '' })}</p> : null}
      <p className={property.nowText}>{t.sub}</p>
      {next ? (
        <Button fullWidth variant="secondary" className={styles.saveStars} disabled={busy || !good} onClick={() => void save()}>
          {t.save}
        </Button>
      ) : null}
    </section>
  );
}
