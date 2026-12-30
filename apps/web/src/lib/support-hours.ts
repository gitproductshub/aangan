'use client';

import { SUPPORT, supportOpen, type SupportTime, supportDue, type TicketCategory, type TicketPriority } from '@aangan/validation';
import { useEffect, useState } from 'react';
import { fill } from '../i18n/config';
import type { Messages } from '../i18n/messages';
import { api } from './api';
import { dateText, minuteText, weekdayText } from './date';

/** GET /support/contact. */
export interface SupportContact {
  phone: string | null;
  whatsapp: string | null;
  opens: number;
  closes: number;
  days: readonly number[];
  answer: Record<TicketPriority, number>;
  /** Kinds a member cannot choose now. */
  off: TicketCategory[];
}
const FIRST: SupportContact = { phone: null, whatsapp: null, opens: SUPPORT.opens, closes: SUPPORT.closes, days: SUPPORT.days, answer: SUPPORT.answer, off: [] };

/** What Super Admin has set for support (Phase 10.10); null while it loads. Without an answer: no number, and the hours Aangan came with. */
export function useSupport(): SupportContact | null {
  const [contact, setContact] = useState<SupportContact | null>(null);
  useEffect(() => {
    let here = true;
    void api<Partial<SupportContact>>('/support/contact').then((res) => {
      if (here) setContact({ ...FIRST, ...(res.ok && res.data) });
    });
    return () => {
      here = false;
    };
  }, []);
  return contact;
}

type Words = Messages['supportHours'];
/** The week begins on Monday. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
const isFirstTime = ({ opens, closes, days }: SupportTime): boolean => opens === SUPPORT.opens && closes === SUPPORT.closes && WEEK.every((d) => days.includes(d) === SUPPORT.days.includes(d));

/** "Monday to Saturday", "Every day", or the days one by one. */
export function daysText(t: Words, days: readonly number[], locale: string, length: 'long' | 'short' = 'long'): string {
  const those = WEEK.filter((d) => days.includes(d));
  if (those.length === 7) return t.every;
  const name = (d: number) => weekdayText(d, locale, length);
  const [first, last] = [WEEK.indexOf(those[0] ?? 1), WEEK.indexOf(those.at(-1) ?? 1)];
  return those.length > 2 && last - first === those.length - 1 ? fill(t.run, { a: name(those[0]!), b: name(those.at(-1)!) }) : those.map(name).join(', ');
}
/** "Monday to Saturday, 10:00 AM to 7:00 PM". */
export function timesText(t: Words, { opens, closes, days }: SupportTime, locale: string, length: 'long' | 'short' = 'long'): string {
  const which = daysText(t, days, locale, length);
  return opens === 0 && closes === 24 ? fill(t.allDay, { d: which }) : fill(t.hours, { d: which, a: minuteText(opens * 60), b: minuteText(closes * 60) });
}
/** "Support is open now, till 7:00 PM", or when it opens. */
export function nowText(t: Words, time: SupportTime, now = new Date()): string {
  if (supportOpen(now, time)) return time.opens === 0 && time.closes === 24 ? t.openAll : fill(t.open, { t: minuteText(time.closes * 60) });
  return fill(t.closed, { d: dateText(supportDue(now, 0, time).toISOString()), t: minuteText(time.opens * 60) });
}
/** The line of the website: its own words as long as the hours are the first ones, else the hours of now. */
export function siteHours(t: Words, own: string, time: SupportContact, locale: string, length: 'long' | 'short' = 'long'): string {
  return time.opens === undefined || isFirstTime(time) ? own : fill(t.site, { h: timesText(t, time, locale, length) });
}
