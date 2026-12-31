'use client';

import Link from 'next/link';
import { useCallback, useState } from 'react';
import { Badge } from '../../../components/Chip';
import { Icon, ICON } from '../../../components/icons';
import { LoadFailed } from '../../../components/LoadFailed';
import { usePreferences } from '../../../components/PreferencesProvider';
import { fill } from '../../../i18n/config';
import { api } from '../../../lib/api';
import { addDays, dayDate, indiaTime, mondayOf, monthName, todayDay, weekdayName } from '../../../lib/date';
import { ADD_ICON } from '../../../lib/panel-nav';
import { AddText, Nothing } from '../_admin/ControlTable';
import control from '../_admin/ControlTable.module.css';
import calendar from '../_admin/Calendar.module.css';
import { useRefresh } from '../_admin/useRefresh';
import enquiry from '../_enquiry/Enquiry.module.css';
import { VISIT_TONE, whoText } from '../_enquiry/enquiry-types';
import { onlyLooks, useMember } from '../member-context';
import type { VisitLine } from './lead-types';
import styles from './Leads.module.css';

const WEEKS = 6;
/** So many stand in a day on a computer; the rest is a number. */
const IN_A_DAY = 2;
const monthOf = (day: string, more: number): string => {
  const [year = 0, month = 0] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + more, 1)).toISOString().slice(0, 10);
};

/** "Calendar" (P2 "Site visit"; Phase 6.5): a month, and the visits of the chosen day. Sales sees only the visits of his own customers. */
export function VisitsScreen() {
  const { messages, locale } = usePreferences();
  const { lead: t, enquiry: e, admin, dash } = messages;
  const sales = onlyLooks(useMember());
  const [day, setDay] = useState(todayDay);
  const [month, setMonth] = useState(() => monthOf(todayDay(), 0));
  const [shown, setShown] = useState<{ from: string; visits: VisitLine[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const from = mondayOf(month);
  const load = useCallback(async () => {
    const res = await api<VisitLine[]>(`/builder/visits?from=${from}&days=${WEEKS * 7}`);
    setFailed(!res.ok);
    if (res.ok) setShown({ from, visits: res.data });
  }, [from]);
  useRefresh(load);
  const visits = shown?.from === from ? shown.visits : null;
  const on = (d: string) => (visits ?? []).filter((v) => indiaTime(v.at).day === d);
  const go = (next: string) => {
    setMonth(next);
    // Another month: its first day, this one: today.
    setDay(next === monthOf(todayDay(), 0) ? todayDay() : next);
  };
  const name = (v: VisitLine) => whoText(v.lead, e);
  const last = addDays(monthOf(month, 1), -1);
  const days = Array.from({ length: Math.ceil((Date.parse(last) - Date.parse(from)) / 86_400_000 / 7 + 0.01) * 7 }, (_, i) => addDays(from, i));
  const today = todayDay();
  const list = on(day);
  const plan = (
    <Link href="/app/enquiries?for=visit" className={control.add}>
      <AddText text={t.plan} />
    </Link>
  );
  if (failed && !shown) return <LoadFailed onRetry={() => void load()} />;
  return (
    <div className={styles.calendar}>
      <section className={styles.month} aria-label={t.visits}>
        <div className={styles.bar}>
          <button type="button" className={calendar.round} aria-label={dash.monthBefore} onClick={() => go(monthOf(month, -1))}>
            <Icon path={ICON.chevronLeft} size={17} strokeWidth={2.2} />
          </button>
          <h2 aria-live="polite">{`${monthName(month, locale, 'long')} ${month.slice(0, 4)}`}</h2>
          <button type="button" className={calendar.round} aria-label={dash.monthAfter} onClick={() => go(monthOf(month, 1))}>
            <Icon path={ICON.chevronRight} size={17} strokeWidth={2.2} />
          </button>
          <button type="button" className={styles.today} disabled={day === today && month === monthOf(today, 0)} onClick={() => go(monthOf(today, 0))}>
            {admin.today}
          </button>
        </div>
        <div className={styles.grid} aria-busy={visits === null}>
          {days.slice(0, 7).map((d) => (
            <span key={d} className={styles.weekday}>
              {weekdayName(d, locale, 'short')}
            </span>
          ))}
          {days.map((d) => {
            const there = on(d);
            return (
              <button
                key={d}
                type="button"
                className={[styles.cell, d.slice(0, 7) !== month.slice(0, 7) && styles.other].filter(Boolean).join(' ')}
                aria-label={there.length ? `${dayDate(d)}, ${fill(t.many, { n: there.length })}` : dayDate(d)}
                aria-pressed={d === day}
                aria-current={d === today ? 'date' : undefined}
                onClick={() => setDay(d)}
              >
                <span className={styles.number}>{Number(d.slice(8))}</span>
                {there.length ? (
                  <span className={styles.inDay} aria-hidden="true">
                    <span className={there.some((v) => v.state === 'ASKED') ? `${styles.count} ${styles.open}` : styles.count}>{there.length}</span>
                    {there.slice(0, IN_A_DAY).map((v) => (
                      <span key={v.id} className={v.state === 'ASKED' ? `${styles.bit} ${styles.open}` : styles.bit}>
                        <b>{indiaTime(v.at).time}</b> {name(v)}
                      </span>
                    ))}
                    {there.length > IN_A_DAY ? <span className={styles.more}>+{there.length - IN_A_DAY}</span> : null}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>
      <section className={styles.dayCard} aria-label={dayDate(day)}>
        <div className={styles.dayHead}>
          <h2>
            <small>{day === today ? admin.today : weekdayName(day, locale, 'long')}</small>
            {dayDate(day)}
          </h2>
          {plan}
        </div>
        {visits && list.length === 0 ? (
          <div className={styles.noVisit}>
            <Nothing icon={ADD_ICON.visit} title={t.noVisit} />
          </div>
        ) : (
          <ul className={enquiry.lines}>
            {list.map((v) => (
              <li key={v.id}>
                <Link href={`/app/enquiries/${v.lead.id}`} className={enquiry.line}>
                  <span className={styles.time}>{indiaTime(v.at).time}</span>
                  <span className={enquiry.lineText}>
                    <b className={enquiry.lineSub}>{name(v)}</b>
                    <span className={enquiry.lineSub}>{v.project ?? t.projectShut}</span>
                    {sales ? null : <span className={enquiry.lineSub}>{v.to ? fill(t.withOne, { n: v.to }) : t.free}</span>}
                    <Badge tone={VISIT_TONE[v.state]}>{e.visit.chip[v.state]}</Badge>
                  </span>
                  <Icon path={ICON.chevronRight} size={18} className={enquiry.go} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
