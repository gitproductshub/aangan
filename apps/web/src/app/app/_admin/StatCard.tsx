'use client';

import Link from 'next/link';
import { Icon, ICON } from '../../../components/icons';
import styles from './Members.module.css';

/** One card with a number (V5-33). A tap shows what is behind the number: another page (`href`), or the list below. */
export function StatCard({
  tone,
  icon,
  label,
  value,
  sub,
  subTone,
  href,
  pressed,
  onClick,
}: {
  tone: string | undefined;
  icon: string;
  label: string;
  /** A sum of money comes as text. */
  value: number | string | undefined;
  sub?: string;
  subTone?: string;
  href?: string;
  pressed?: boolean;
  onClick?: () => void;
}) {
  const inside = (
    <>
      <span className={`${styles.statIcon} ${tone}`}>
        <Icon path={icon} size={20} />
      </span>
      <span className={styles.statText}>
        <span className={styles.statLabel}>{label}</span>
        <span className={styles.statValue}>
          {value ?? '–'}
          <Icon path={ICON.chevronRight} size={16} />
        </span>
        {sub ? <span className={`${styles.statSub} ${subTone ?? ''}`}>{sub}</span> : null}
      </span>
    </>
  );
  return href ? (
    <Link href={href} className={styles.stat} onClick={onClick}>
      {inside}
    </Link>
  ) : (
    <button type="button" aria-pressed={pressed} className={styles.stat} onClick={onClick}>
      {inside}
    </button>
  );
}
