'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import styles from './Board.module.css';

const LEFT = 'M15 6l-6 6l6 6';
const CALENDAR = 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM16 3v4M8 3v4M4 11h16';

/** "‹ 2026 ›" and the list of his years (locked Panel-UI). On a phone the list pushes the rest down, on a computer it lies over the chart. */
export function YearPick({ year, since, now, wide, onPick }: { year: number; since: number; now: number; wide: boolean; onPick: (year: number) => void }) {
  const t = usePreferences().messages.brokerHome;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    const beside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', beside);
    return () => document.removeEventListener('pointerdown', beside);
  }, [open]);
  const shut = () => {
    setOpen(false);
    button.current?.focus();
  };
  const years = Array.from({ length: now - since + 1 }, (_, i) => since + i);
  const words = fill(t.since, { y: since });
  return (
    <div ref={box} className={wide ? styles.yearWide : styles.year} onKeyDown={(e) => e.key === 'Escape' && open && shut()}>
      <button type="button" className={styles.step} aria-label={t.prev} disabled={year <= since} onClick={() => onPick(year - 1)}>
        <Icon path={LEFT} size={18} strokeWidth={2.4} />
      </button>
      <button ref={button} type="button" className={styles.yearNow} aria-expanded={open} aria-label={`${t.pick}: ${year}`} onClick={() => setOpen(!open)}>
        <Icon path={CALENDAR} size={16} strokeWidth={2} />
        {year}
        <Icon path={open ? 'M6 15l6-6l6 6' : 'M6 9l6 6l6-6'} size={16} strokeWidth={2.4} />
      </button>
      <button type="button" className={styles.step} aria-label={t.next} disabled={year >= now} onClick={() => onPick(year + 1)}>
        <Icon path={ICON.chevronRight} size={18} strokeWidth={2.4} />
      </button>
      {wide ? <span className={styles.since}>{words}</span> : null}
      {open ? (
        <div className={styles.years}>
          <div className={styles.yearsHead}>
            <p>{t.pick}</p>
            <p>{words}</p>
          </div>
          <div role="listbox" aria-label={t.pick} className={styles.yearList}>
            {years.map((y) => (
              <button
                key={y}
                type="button"
                role="option"
                aria-selected={y === year}
                onClick={() => {
                  onPick(y);
                  shut();
                }}
              >
                {y}
                {y === now ? <span>{t.thisYear}</span> : null}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
