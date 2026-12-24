'use client';

import { useEffect, useState } from 'react';
import styles from './DayScene.module.css';

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

/** Sunrise until 12, high sun until 17, sunset until 19, then the moon until 5 (the phone's own clock). */
export function dayPart(hour: number): DayPart {
  if (hour < 5 || hour >= 19) return 'night';
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
}

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];
const STARS = [
  [84, 24, 1.5],
  [98, 50, 1.1],
  [142, 20, 1.6],
  [146, 58, 1.2],
  [70, 46, 1],
] as const;

/**
 * The little sky at the right side of the greeting card (owner, 24/12/2026): the sun comes up, stands high or goes down behind
 * the houses, at night the moon. Only a picture: it says nothing a screen reader needs. Stands still with "reduce motion".
 */
export function DayScene() {
  // Known only on the phone itself (its clock), so it appears after the page is there.
  const [part, setPart] = useState<DayPart | null>(null);
  useEffect(() => {
    const look = () => setPart(dayPart(new Date().getHours()));
    look();
    const timer = window.setInterval(look, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  if (!part) return null;
  return (
    <div className={`${styles.scene} ${styles[part]}`} data-scene={part} aria-hidden="true">
      <svg viewBox="0 0 160 112" preserveAspectRatio="xMaxYMax meet" className={styles.art}>
        {part === 'night' ? (
          <>
            {STARS.map(([x, y, r]) => (
              <circle key={x} cx={x} cy={y} r={r} className={styles.star} />
            ))}
            <g className={styles.body}>
              <circle cx="118" cy="38" r="25" className={styles.halo} />
              <path d="M123 22a17 17 0 1 0 11 24a14 14 0 0 1 -11 -24z" className={styles.disc} />
            </g>
          </>
        ) : (
          <g className={styles.body}>
            <circle cx="118" cy="40" r="28" className={styles.halo} />
            <g className={styles.rays}>
              {RAYS.map((turn) => (
                <path key={turn} d="M118 17v-5" transform={`rotate(${turn} 118 40)`} />
              ))}
            </g>
            <circle cx="118" cy="40" r="15" className={styles.disc} />
          </g>
        )}
        {part === 'afternoon' ? <path d="M86 66a7 7 0 0 1 2 -13.700a10 10 0 0 1 18.500 -1a8 8 0 0 1 3.500 14.700z" className={styles.cloud} /> : null}
        {/* The homes in front: the sun comes up and goes down behind them. */}
        <path d="M46 112v-7q32 -13 62 -10t52 -5v22z" className={styles.hill} />
        <path d="M84 112v-14l11 -9l11 9v14zM110 112v-26h15v26zM129 112v-15l10 -8l10 8v15z" className={styles.homes} />
        <path d="M92 101h6v5h-6zM114 91h3v4h-3zM119 91h3v4h-3zM114 99h3v4h-3zM119 99h3v4h-3zM136 100h6v5h-6z" className={styles.windows} />
      </svg>
    </div>
  );
}
