'use client';

import { type PointerEvent, useEffect, useRef } from 'react';
import { usePreferences } from '../../../components/PreferencesProvider';
import { nameIn } from '../../app/_property/property-types';
import styles from './List.module.css';
import type { SiteType } from './site-types';

/** Pixels a millisecond, and how long the strip rests after a finger (Website-LOCKED.dc.html). */
const DRIFT = 0.04;
const REST_MS = 1800;

/**
 * The kinds of property. On a computer they stand in rows; on a phone they are one strip that moves on by itself, without an end, and follows
 * the finger. Who wants less motion gets a strip that stands still.
 */
export function TypeStrip({ label, types, chosen, onPick, more }: { label: string; types: SiteType[]; chosen: string | undefined; onPick: (type?: string) => void; /** One more at the end that leads to a page of its own. */ more?: { text: string; go: () => void } }) {
  const { messages, locale } = usePreferences();
  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const move = useRef({ off: 0, from: 0, start: null as number | null, dragged: 0, rest: 0 });
  useEffect(() => {
    const m = move.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = 0;
    let frame = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const gone = last ? Math.min(50, now - last) : 16;
      last = now;
      const strip = track.current;
      // One round of the strip; 0 where it stands in rows (a computer).
      const second = strip?.children[1] as HTMLElement | undefined;
      const round = second?.offsetLeft ?? 0;
      if (!strip || !round) return strip?.style.removeProperty('transform');
      if (m.start === null && !still && now >= m.rest) m.off -= DRIFT * gone;
      m.off = ((m.off % round) - round) % round;
      strip.style.transform = `translate3d(${m.off.toFixed(2)}px, 0, 0)`;
    };
    frame = requestAnimationFrame(tick);
    const el = box.current;
    // With Tab: the browser brings the button into view by itself, and it must not run away from under it.
    const hold = () => (m.rest = Infinity);
    const free = () => (m.rest = performance.now() + REST_MS);
    const wheel = (e: WheelEvent) => {
      if (!e.deltaX) return;
      m.off -= e.deltaX;
      free();
    };
    el?.addEventListener('focusin', hold);
    el?.addEventListener('focusout', free);
    el?.addEventListener('wheel', wheel, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      el?.removeEventListener('focusin', hold);
      el?.removeEventListener('focusout', free);
      el?.removeEventListener('wheel', wheel);
    };
  }, []);
  const down = (e: PointerEvent) => {
    const m = move.current;
    Object.assign(m, { start: e.clientX, from: m.off, dragged: 0 });
  };
  const drag = (e: PointerEvent) => {
    const m = move.current;
    if (m.start === null) return;
    m.off = m.from + e.clientX - m.start;
    m.dragged = Math.max(m.dragged, Math.abs(e.clientX - m.start));
  };
  const up = () => {
    const m = move.current;
    if (m.start === null) return;
    m.start = null;
    m.rest = performance.now() + REST_MS;
  };
  // A finger that moved the strip did not choose anything.
  const pick = (type?: string) => {
    if (move.current.dragged <= 4) onPick(type);
    move.current.dragged = 0;
  };
  const leave = () => {
    if (move.current.dragged <= 4) more?.go();
    move.current.dragged = 0;
  };
  const chips = (copy: boolean) => [
    ...[undefined, ...types].map((e) => (
      <button key={e?.id ?? 'all'} type="button" aria-pressed={copy ? undefined : chosen === e?.id} data-on={chosen === e?.id || undefined} tabIndex={copy ? -1 : undefined} onClick={() => pick(e?.id)}>
        {e ? nameIn(e, locale) : messages.site.allTypes}
      </button>
    )),
    more ? (
      <button key="more" type="button" tabIndex={copy ? -1 : undefined} onClick={leave}>
        {more.text}
      </button>
    ) : null,
  ];
  return (
    <div ref={box} role="group" aria-label={label} className={styles.strip} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}>
      <div ref={track} className={styles.track}>
        <div>{chips(false)}</div>
        <div aria-hidden="true">{chips(true)}</div>
      </div>
    </div>
  );
}
