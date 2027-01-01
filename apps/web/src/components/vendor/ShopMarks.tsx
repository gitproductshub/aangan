'use client';

import { SITE_ICON } from '../../app/(site)/_site/site-icons';
import { fill } from '../../i18n/config';
import { STAR } from '../../lib/page-icons';
import { Badge } from '../Chip';
import { Icon } from '../icons';
import { useMessages } from '../PreferencesProvider';
import styles from './ShopMarks.module.css';

/** "Verified" and the stars of a shop beside its name (P6; Phase 8.4); nothing where there is nothing to say. */
export function ShopMarks({ featured, verified, rating }: { /** It paid for a place on top, and says so (Phase 11.9). */ featured?: boolean; verified: boolean; rating: { stars: number; n: number } | null }) {
  const { vendors: t, first } = useMessages().site;
  if (!featured && !verified && !rating) return null;
  return (
    <div className={styles.marks}>
      {featured ? <Badge tone="info">{first[1]}</Badge> : null}
      {verified ? (
        <span className={styles.verified} title={t.verifiedSub}>
          <Icon path={SITE_ICON.shield} size={15} strokeWidth={2.2} />
          {t.verified}
        </span>
      ) : null}
      {rating ? (
        <span className={styles.stars} role="img" aria-label={`${fill(t.stars, { s: rating.stars })}, ${fill(t.ratings, { n: rating.n })}`}>
          <Icon path={STAR} size={14} />
          <b>{rating.stars.toFixed(1)}</b>({rating.n})
        </span>
      ) : null}
    </div>
  );
}
