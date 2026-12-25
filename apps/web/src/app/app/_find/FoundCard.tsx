'use client';

import Link from 'next/link';
import { Badge } from '../../../components/Chip';
import { Icon } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { PIN } from '../_admin/MemberRows';
import { Picture } from '../_property/Preview';
import { confirmedText, depositOf, placeOf, priceOf, rateText, sizeText, titleOf, wordsFor } from '../_property/property-types';
import type { OpenLine } from './find-types';
import styles from './Find.module.css';
import { Heart } from './Heart';

/** One property somebody may want: the photo first, then price, what and where; the heart saves it without opening it. */
export function FoundCard({ listing: l }: { listing: OpenLine }) {
  const { messages, locale } = usePreferences();
  const t = wordsFor(messages.property, l);
  const title = titleOf(l, t, locale);
  const place = placeOf(l, locale);
  const facts = [l.size ? sizeText(l.size, l.unit, t) : null, l.furnishing ? t.furnishings[l.furnishing] : null, depositOf(l, t) ?? rateText(l, t)].filter(Boolean);
  const tag = l.sold ? <Badge tone="bad">{t.status.SOLD}</Badge> : l.negotiating ? <Badge tone="info">{t.deal.talksChip}</Badge> : null;
  return (
    <li className={`${styles.card} ${styles.found}`}>
      <Link href={`/app/find/${l.id}`} className={styles.foundLink} aria-label={[title, place, priceOf(l, messages)].filter(Boolean).join(', ')}>
        <span className={styles.shot}>
          <Picture listing={l} />
          {tag ? <span className={styles.shotTag}>{tag}</span> : null}
        </span>
        <span className={styles.foundBody}>
          <b className={styles.foundPrice}>{priceOf(l, messages)}</b>
          <span className={styles.foundTitle}>{title}</span>
          <span className={styles.foundPlace}>
            <Icon path={PIN} size={15} />
            <span>
              {place}
              {l.away === undefined ? null : (
                <>
                  {' · '}
                  <span className={styles.away}>{fill(messages.find.away, { n: l.away < 10 ? Math.max(0.5, l.away) : Math.round(l.away) })}</span>
                </>
              )}
            </span>
          </span>
          <span className={styles.foundFacts}>{facts.join('  ·  ')}</span>
          <span className={styles.foundFoot}>{l.sold ? null : l.mine ? <b>{messages.find.mine}</b> : l.confirmedAt ? confirmedText(l.confirmedAt, t) : null}</span>
        </span>
      </Link>
      {l.mine ? null : <Heart id={l.id} saved={l.saved} name={title} />}
    </li>
  );
}
