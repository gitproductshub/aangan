'use client';

import { CALENDAR_YEARS } from '@aangan/validation';
import { useLayoutEffect, useRef, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { addDays, dayDate, mondayOf, monthName, todayDay, weekdayName } from '../../../lib/date';
import styles from './Calendar.module.css';
import { ARROW } from './MembersTop';

const [FIRST_YEAR, LAST_YEAR] = CALENDAR_YEARS;
const YEARS = Array.from({ length: LAST_YEAR - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i);
const FIRST_DAY = `${FIRST_YEAR}-01-01`;
const LAST_DAY = `${LAST_YEAR}-12-31`;
const first = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}-01`;
export type View = 'days' | 'months' | 'years';

/** Days, months or years to choose from (design-reference/superadmin-dashboard, photo 3): Monday first, 2026 to 2126. */
function Calendar({ from, to, last = LAST_DAY, view, onView, onPick }: { from: string | null; to: string | null; /** Days after this one cannot be chosen. */ last?: string; view: View; onView: (view: View) => void; onPick: (day: string) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.dash;
  const [shown, setShown] = useState(() => `${(to ?? from ?? todayDay()).slice(0, 7)}-01`);
  const year = Number(shown.slice(0, 4));
  const month = Number(shown.slice(5, 7));
  const today = todayDay();
  const years = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = years.current;
    const chosen = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (view === 'years' && box && chosen) box.scrollTop = chosen.offsetTop - box.offsetTop;
  }, [view]);
  const before = first(month === 1 ? year - 1 : year, month === 1 ? 12 : month - 1);
  const next = first(month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1);
  const start = mondayOf(shown);
  const length = Math.round((Date.parse(next) - Date.parse(start)) / 86_400_000);
  const days = Array.from({ length: Math.ceil(length / 7) * 7 }, (_, i) => addDays(start, i));
  const end = to ?? from;
  const go = (to: string) => {
    setShown(to);
    onView('days');
  };
  return (
    <div>
      <div className={styles.bar}>
        <button type="button" className={styles.round} aria-label={t.monthBefore} disabled={before < FIRST_DAY} onClick={() => go(before)}>
          <Icon path={ICON.chevronLeft} size={17} strokeWidth={2.2} />
        </button>
        <button type="button" className={styles.choose} aria-expanded={view === 'months'} onClick={() => onView(view === 'months' ? 'days' : 'months')}>
          {monthName(shown, locale, 'long')}
          <Icon path={ICON.chevronDown} size={15} />
        </button>
        <button type="button" className={styles.choose} aria-expanded={view === 'years'} onClick={() => onView(view === 'years' ? 'days' : 'years')}>
          {year}
          <Icon path={ICON.chevronDown} size={15} />
        </button>
        <button type="button" className={styles.round} aria-label={t.monthAfter} disabled={next > last} onClick={() => go(next)}>
          <Icon path={ICON.chevronRight} size={17} strokeWidth={2.2} />
        </button>
      </div>
      {view === 'days' ? (
        <div className={styles.days}>
          {days.slice(0, 7).map((d) => (
            <span key={d} className={styles.weekday}>
              {weekdayName(d, locale, 'short')}
            </span>
          ))}
          {days.map((d) => {
            const edge = d === from || d === end;
            const inside = from !== null && end !== null && from !== end && d >= from && d <= end;
            return (
              <span key={d} className={[styles.cell, inside && styles.inside, inside && d === from && styles.start, inside && d === end && styles.end].filter(Boolean).join(' ')}>
                <button
                  type="button"
                  className={[styles.day, d.slice(0, 7) !== shown.slice(0, 7) && styles.other, d === today && styles.today].filter(Boolean).join(' ')}
                  aria-label={dayDate(d)}
                  aria-pressed={edge}
                  aria-current={d === today ? 'date' : undefined}
                  disabled={d > last || d < FIRST_DAY}
                  onClick={() => onPick(d)}
                >
                  {Number(d.slice(8))}
                </button>
              </span>
            );
          })}
        </div>
      ) : view === 'months' ? (
        <div className={styles.months}>
          {Array.from({ length: 12 }, (_, i) => first(year, i + 1)).map((m) => (
            <button key={m} type="button" className={styles.box} aria-pressed={m === shown} disabled={m > last} onClick={() => go(m)}>
              {monthName(m, locale, 'short')}
            </button>
          ))}
        </div>
      ) : (
        <div ref={years} className={styles.years}>
          {YEARS.map((y) => (
            // Another year can end before this month begins.
            <button key={y} type="button" className={styles.box} aria-pressed={y === year} disabled={first(y, 1) > last} onClick={() => go(first(y, month) > last ? `${last.slice(0, 7)}-01` : first(y, month))}>
              {y}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** One day: a tap chooses it. */
export function OneDay({ day, last, view, onView, onPick }: { day: string; last?: string; view: View; onView: (view: View) => void; onPick: (day: string) => void }) {
  const t = usePreferences().messages;
  return (
    <>
      <Calendar from={day} to={day} last={last} view={view} onView={onView} onPick={onPick} />
      <div className={styles.foot}>
        <button type="button" className={styles.quiet} onClick={() => onPick(todayDay())}>
          {t.admin.today}
        </button>
      </div>
    </>
  );
}

export interface Range {
  from: string;
  to: string;
}
/** From - To (photo 2): the first tap is From, the second To; "Clear" = the last 7 days again. */
export function FromTo({ range, view, onView, onBegin, onShow, onClear }: { range: Range; view: View; onView: (view: View) => void; onBegin: () => void; onShow: (range: Range) => void; onClear: () => void }) {
  const { messages } = usePreferences();
  const t = messages.dash;
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState<string | null>(range.to);
  const [active, setActive] = useState<'from' | 'to'>('from');
  const pick = (day: string) => {
    onBegin();
    if (active === 'to' && day >= from) return setTo(day);
    // A new From; the old To stays only when it still comes after it.
    setFrom(day);
    if (active === 'to' || (to !== null && to < day)) setTo(null);
    setActive('to');
  };
  return (
    <>
      <div className={styles.pair}>
        {(['from', 'to'] as const).map((which) => {
          const value = which === 'from' ? from : to;
          return (
            <button key={which} type="button" className={styles.which} aria-pressed={active === which} onClick={() => setActive(which)}>
              <small>{t[which]}</small>
              <span>{value ? dayDate(value) : '–'}</span>
            </button>
          );
        })}
        <Icon path={ARROW} size={16} className={styles.arrow} />
      </div>
      <Calendar from={from} to={to} last={todayDay()} view={view} onView={onView} onPick={pick} />
      <div className={styles.foot}>
        <button type="button" className={styles.quiet} onClick={onClear}>
          {t.clear}
        </button>
        <button type="button" className={styles.show} disabled={!to} onClick={() => to && onShow({ from, to })}>
          {t.show}
        </button>
      </div>
    </>
  );
}
