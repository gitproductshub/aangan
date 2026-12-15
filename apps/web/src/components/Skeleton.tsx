import type { CSSProperties } from 'react';
import styles from './Skeleton.module.css';

/** One grey placeholder block while data loads. */
function Skeleton({ width = '100%', height = 14, round = false }: { width?: CSSProperties['width']; height?: number; round?: boolean }) {
  return (
    <span aria-hidden="true" className={[styles.box, round && styles.round].filter(Boolean).join(' ')} style={{ width, height }} />
  );
}

/** Placeholder for a list (e.g. customers): a circle and two lines per row. */
export function SkeletonList({ rows = 3, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-busy="true">
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.row}>
          <Skeleton width={44} height={44} round />
          <div className={styles.lines}>
            <Skeleton width="60%" height={15} />
            <Skeleton width="40%" height={12} />
          </div>
        </div>
      ))}
    </div>
  );
}
