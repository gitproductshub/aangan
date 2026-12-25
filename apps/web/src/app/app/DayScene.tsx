'use client';

import { type ReactNode, useEffect, useState } from 'react';
import styles from './DayScene.module.css';

export type DayPart = 'dawn' | 'morning' | 'afternoon' | 'evening' | 'night';

/** First light until 7, morning until 12, high sun until 17, sunset until 19, then the moon until 5 (the phone's own clock). */
export function dayPart(hour: number): DayPart {
  if (hour < 5 || hour >= 19) return 'night';
  return hour < 7 ? 'dawn' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
}

export type Greeting = 'morning' | 'afternoon' | 'evening' | 'night' | 'late';
/** The words beside it (owner, 25/12/2026): late night until 5, morning until 12, afternoon until 17, evening until 21, then night. */
export function greetingAt(hour: number): Greeting {
  if (hour < 5) return 'late';
  return hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 21 ? 'evening' : 'night';
}

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];
/** A real star with five points, 10 high. */
const STAR = 'M0 -5L1.32 -1.82L4.76 -1.55L2.14 0.7L2.94 4.05L0 2.25L-2.94 4.05L-2.14 0.7L-4.76 -1.55L-1.32 -1.82z';
const STARS = [
  [84, 24, 0.6],
  [98, 52, 0.45],
  [144, 16, 0.65],
  [148, 60, 0.5],
  [68, 48, 0.42],
] as const;
const CLOUD = 'M-14 7a7 7 0 0 1 2 -13.7a10 10 0 0 1 18.5 -1a8 8 0 0 1 3.5 14.7z';

/** Flies through the picture, is away for a moment and comes again: height, size and place in the row from the CSS class. */
const Bird = ({ way }: { way: string | undefined }) => (
  <g className={`${styles.fly} ${way}`}>
    <g className={styles.bob}>
      <path d="M-10 -1.5L-4 -0.5Q0 -3.5 4.5 -2.2L8.5 -0.6L4.8 0.9Q0 3 -5 1.3z" />
      <path d="M-3 -0.6Q-4 -7 -8.5 -10.5Q1.5 -9 2.8 -1z" className={styles.wing} />
    </g>
  </g>
);
/** Breaks off, falls to the left with three lines behind it, and is gone. */
const FallingStar = ({ x, y, when }: { x: number; y: number; when: string | undefined }) => (
  <g transform={`translate(${x} ${y}) rotate(-22)`}>
    <g className={`${styles.fall} ${when}`}>
      <path d="M9 0H38M7 -4H26M7 4H29" className={styles.trail} stroke="url(#sky-trail)" />
      <path d={STAR} transform="rotate(22) scale(1.25)" className={styles.fallen} />
    </g>
  </g>
);

const EXTRA: Record<DayPart, ReactNode> = {
  // The first birds, and mist over the ground.
  dawn: (
    <g className={styles.birds}>
      <Bird way={styles.bird1} />
      <Bird way={styles.bird2} />
    </g>
  ),
  morning: (
    <g className={styles.birds}>
      <Bird way={styles.bird1} />
      <Bird way={styles.bird2} />
      <Bird way={styles.bird3} />
    </g>
  ),
  // Clouds that pass, and a kite over the roofs.
  afternoon: (
    <>
      <path d={CLOUD} className={`${styles.cloud} ${styles.cloud1}`} />
      <path d={CLOUD} className={`${styles.cloud} ${styles.cloud2}`} />
      <g className={styles.kite}>
        <path d="M74 24Q80 62 95 90" className={styles.string} />
        <path d="M74 5L82 14.5L74 26L66 14.5z" className={styles.kiteSail} />
        <path d="M74 5V26M66 14.5Q74 9 82 14.5" className={styles.kiteStick} />
        <path d="M74 26L70.5 32H77.5z" className={styles.kiteSail} />
      </g>
    </>
  ),
  // Long clouds, and two birds on their way home.
  evening: (
    <>
      <path d="M58 30h30M66 35h34M128 24h26" className={styles.streaks} />
      <g className={styles.birds}>
        <Bird way={styles.home1} />
        <Bird way={styles.home2} />
      </g>
    </>
  ),
  night: (
    <>
      <defs>
        <linearGradient id="sky-trail" gradientUnits="userSpaceOnUse" x1="7" x2="38" y1="0" y2="0">
          <stop className={styles.trailFrom} />
          <stop offset="1" className={styles.trailTo} />
        </linearGradient>
      </defs>
      {STARS.map(([x, y, size]) => (
        <path key={x} d={STAR} transform={`translate(${x} ${y}) scale(${size})`} className={styles.star} />
      ))}
      <FallingStar x={104} y={10} when={styles.first} />
      <FallingStar x={76} y={9} when={styles.second} />
      <FallingStar x={146} y={6} when={styles.third} />
    </>
  ),
};

/**
 * The little sky at the right side of the greeting card (owner, 24/12/2026): the sun comes up with the birds, stands high over
 * a kite or goes down behind the houses, at night the moon and falling stars. Only a picture: it says nothing a screen reader
 * needs. Stands still with "reduce motion".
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
  const sun = (
    <g className={styles.body}>
      <circle cx="118" cy="40" r="28" className={styles.halo} />
      <g className={styles.rays}>
        {RAYS.map((turn) => (
          <path key={turn} d="M118 17v-5" transform={`rotate(${turn} 118 40)`} />
        ))}
      </g>
      <circle cx="118" cy="40" r="15" className={styles.disc} />
    </g>
  );
  const moon = (
    <g className={styles.body}>
      <circle cx="118" cy="38" r="25" className={styles.halo} />
      <path d="M123 22a17 17 0 1 0 11 24a14 14 0 0 1 -11 -24z" className={styles.disc} />
    </g>
  );
  return (
    <div className={`${styles.scene} ${styles[part]}`} data-scene={part} aria-hidden="true">
      <svg viewBox="0 0 160 112" preserveAspectRatio="xMaxYMax meet" className={styles.art}>
        {part === 'night' ? null : sun}
        {EXTRA[part]}
        {part === 'night' ? moon : null}
        {/* The homes in front: the sun comes up and goes down behind them. */}
        <path d="M46 112v-7q32 -13 62 -10t52 -5v22z" className={styles.hill} />
        <path d="M84 112v-14l11 -9l11 9v14zM110 112v-26h15v26zM129 112v-15l10 -8l10 8v15z" className={styles.homes} />
        {/* One path per home: in the evening their lamps go on one after the other. */}
        <g className={styles.windows}>
          <path d="M92 101h6v5h-6z" />
          <path d="M114 91h3v4h-3zM119 91h3v4h-3zM114 99h3v4h-3zM119 99h3v4h-3z" />
          <path d="M136 100h6v5h-6z" />
        </g>
        {part === 'dawn' ? <path d="M44 96h52M70 103h74M112 91h44" className={styles.mist} /> : null}
      </svg>
    </div>
  );
}
