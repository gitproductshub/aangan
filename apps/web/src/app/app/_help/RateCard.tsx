'use client';

import { type RatingPoint, ratingPoints } from '@aangan/validation';
import { useState } from 'react';
import { Button } from '../../../components/Button';
import { Chip, ChipGroup } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { useMessages } from '../../../components/PreferencesProvider';
import { useToast } from '../../../components/Toast';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { useUnfinished } from '../../../lib/unfinished';
import property from '../_property/Property.module.css';
import styles from './Help.module.css';

const STAR = 'M12 17.75l-6.17 3.25l1.18-6.88l-5-4.87l6.9-1L12 2l3.09 6.25l6.9 1l-5 4.87l1.18 6.88z';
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

/** Who asked an owner gives stars and says with a tap how it was (Common p3). No words of his own until somebody checks them. */
export function RateCard({ enquiryId, rating, onChanged }: { enquiryId: string; rating: { stars: number; points: RatingPoint[] } | null; onChanged: () => Promise<void> }) {
  const messages = useMessages();
  const t = messages.help.rate;
  const toast = useToast();
  // null = as it is saved.
  const [next, setNext] = useState<{ stars: number; points: RatingPoint[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const { stars, points } = next ?? rating ?? { stars: 0, points: [] };
  const known = ratingPoints(stars);
  useUnfinished(next !== null, 'page', { hold: busy });
  const save = async () => {
    setBusy(true);
    const res = await api(`/enquiries/${enquiryId}/rating`, { method: 'POST', body: { stars, points } });
    if (res.ok) await onChanged();
    setBusy(false);
    toast(res.ok ? t.saved : messages.help.wrong.FAIL);
    if (res.ok) setNext(null);
  };
  return (
    <section className={`${property.card} ${property.part}`} aria-busy={busy}>
      <h3 className={property.partTitle}>{t.title}</h3>
      <div role="group" aria-label={t.title} className={styles.fiveStars}>
        {FIVE.map((n) => (
          <button key={n} type="button" aria-label={fill(t.star, { n })} aria-pressed={n === stars} data-on={n <= stars || undefined} disabled={busy} onClick={() => setNext({ stars: n, points: points.filter((p) => ratingPoints(n).includes(p)) })}>
            <Icon path={STAR} size={30} strokeWidth={1.6} />
          </button>
        ))}
      </div>
      {stars > 0 ? (
        <ChipGroup label={t.which}>
          {known.map((p) => (
            <Chip key={p} selected={points.includes(p)} disabled={busy} className={styles.point} onClick={() => setNext({ stars, points: points.includes(p) ? points.filter((x) => x !== p) : [...points, p] })}>
              {t.points[p]}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}
      <p className={property.nowText}>{t.sub}</p>
      {next ? (
        <Button fullWidth variant="secondary" className={styles.saveStars} disabled={busy} onClick={() => void save()}>
          {t.save}
        </Button>
      ) : null}
    </section>
  );
}
