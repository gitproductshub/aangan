'use client';

import { CALENDAR_YEARS } from '@aangan/validation';
import { type TouchEvent, useCallback, useRef, useState } from 'react';
import { Icon, ICON } from '../../../components/icons';
import { usePreferences } from '../../../components/PreferencesProvider';
import { addDays, dayDate, mondayOf, monthName, todayDay, weekdayName } from '../../../lib/date';
import { OneDay, type View } from './Calendar';
import styles from './DashTop.module.css';
import { Notes } from './Notes';
import { PopCard } from './PopCard';
import { SearchLink } from './SearchLink';

export const CALENDAR = 'M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 3v4M16 3v4M4 10.5h16';
const WEEKS = { first: mondayOf(`${CALENDAR_YEARS[0]}-01-01`), last: mondayOf(`${CALENDAR_YEARS[1]}-12-31`) };
/** A finger moved this far to the side = another week. */
const SWIPE = 40;

/** The words above the picker, as in photo 7: dates, month, year. */
export function pickerTitle(t: { chooseDay: string; chooseDates: string; chooseMonth: string; chooseYear: string }, view: View, range = false): string {
  if (view === 'months') return t.chooseMonth;
  if (view === 'years') return t.chooseYear;
  return range ? t.chooseDates : t.chooseDay;
}

/**
 * The top of Super Admin's Home (photos 1 and 5): search, "My notes", the day and its week. A tap on a day shows the work of
 * that day in "To do today" (DECISIONS.md, 25/12/2026); on a phone the calendar is a card of its own.
 */
export function DashTop({ wide, day, onDay }: { wide: boolean; day: string; onDay: (day: string) => void }) {
  const calendar = <DayAndWeek wide={wide} day={day} onDay={onDay} />;
  return (
    <>
      <div className={styles.top}>
        <SearchLink />
        <Notes wide={wide} />
        {wide ? calendar : null}
      </div>
      {wide ? null : calendar}
    </>
  );
}

function DayAndWeek({ wide, day, onDay }: { wide: boolean; day: string; onDay: (day: string) => void }) {
  const { messages, locale } = usePreferences();
  const t = messages.dash;
  const today = todayDay();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('days');
  /** Another week than that of the chosen day, looked at only. */
  const [looked, setLooked] = useState<{ day: string; monday: string } | null>(null);
  const monday = looked?.day === day ? looked.monday : mondayOf(day);
  const move = (weeks: 1 | -1) => {
    const to = addDays(monday, weeks * 7);
    if (to >= WEEKS.first && to <= WEEKS.last) setLooked({ day, monday: to });
  };
  const pick = (to: string) => {
    setLooked(null);
    setOpen(false);
    onDay(to);
  };
  const show = () => {
    setView('days');
    setOpen(true);
  };
  const close = useCallback(() => setOpen(false), []);
  const finger = useRef<{ x: number; y: number } | null>(null);
  const start = (e: TouchEvent) => {
    const at = e.touches[0];
    finger.current = at ? { x: at.clientX, y: at.clientY } : null;
  };
  const end = (e: TouchEvent) => {
    const at = e.changedTouches[0];
    const from = finger.current;
    finger.current = null;
    if (!at || !from) return;
    const x = at.clientX - from.x;
    if (Math.abs(x) > SWIPE && Math.abs(x) > 2 * Math.abs(at.clientY - from.y)) move(x < 0 ? 1 : -1);
  };
  const week = (
    <div role="group" aria-label={t.week} className={styles.week}>
      {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => (
        <button key={d} type="button" className={styles.day} aria-label={`${weekdayName(d, locale, 'long')} ${dayDate(d)}`} aria-pressed={d === day} aria-current={d === today ? 'date' : undefined} onClick={() => pick(d)}>
          <small>{weekdayName(d, locale, 'short')}</small>
          {Number(d.slice(8))}
        </button>
      ))}
    </div>
  );
  const picker = open ? (
    <PopCard title={pickerTitle(t, view)} head={!wide} wide={wide} anchor={button} begun={false} onClose={close}>
      <OneDay day={day} view={view} onView={setView} onPick={pick} />
    </PopCard>
  ) : null;
  if (wide) {
    return (
      <>
        <button ref={button} type="button" className={styles.date} aria-expanded={open} onClick={show}>
          <span className={styles.tile}>
            <Icon path={CALENDAR} size={17} />
          </span>
          <b>{weekdayName(day, locale, 'long')}</b>
          {dayDate(day)}
          <Icon path={ICON.chevronDown} size={15} />
        </button>
        <div className={styles.strip}>
          <button type="button" className={styles.step} aria-label={t.weekBefore} disabled={monday <= WEEKS.first} onClick={() => move(-1)}>
            <Icon path={ICON.chevronLeft} size={15} />
          </button>
          {week}
          <button type="button" className={styles.step} aria-label={t.weekAfter} disabled={monday >= WEEKS.last} onClick={() => move(1)}>
            <Icon path={ICON.chevronRight} size={15} />
          </button>
        </div>
        {picker}
      </>
    );
  }
  return (
    <section className={styles.card} onTouchStart={start} onTouchEnd={end}>
      <div className={styles.cardHead}>
        <span className={styles.tile}>
          <Icon path={CALENDAR} size={21} />
        </span>
        <span className={styles.which}>
          <b>{weekdayName(day, locale, 'long')}</b>
          <span>{dayDate(day)}</span>
        </span>
        <button ref={button} type="button" className={styles.month} aria-expanded={open} onClick={show}>
          {/* The month of the week that is shown (its Thursday). */}
          {monthName(monday === mondayOf(day) ? day : addDays(monday, 3), locale, 'long')}
          <Icon path={ICON.chevronDown} size={16} />
        </button>
      </div>
      {week}
      {picker}
    </section>
  );
}
