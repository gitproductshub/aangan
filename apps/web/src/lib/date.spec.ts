import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en';
import { gu } from '../i18n/gu';
import { hi } from '../i18n/hi';
import { addDays, dateText, dayDate, indiaTime, mondayOf, monthName, timeText, todayDay, weekdayName } from './date';
import { policyVersionText } from './policy';

const src = path.join(__dirname, '..');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.spec\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : [],
  );

describe('dates (owner rule 22/12/2026: 17/12/2026 everywhere)', () => {
  it('day / month / year with two digits; time with 12 hours and AM / PM (owner rule 28/12/2026)', () => {
    const at = new Date(2026, 11, 7, 9, 5).toISOString();
    expect(dateText(at)).toBe('07/12/2026');
    expect(dateText(new Date(2027, 0, 31).toISOString())).toBe('31/01/2027');
    expect(timeText(at)).toBe('9:05\u00a0AM');
    const clock = [[0, 0, '12:00 AM'], [0, 30, '12:30 AM'], [11, 0, '11:00 AM'], [12, 0, '12:00 PM'], [18, 3, '6:03 PM'], [23, 59, '11:59 PM']] as const;
    for (const [h, m, text] of clock) {
      expect(timeText(new Date(2026, 11, 7, h, m).toISOString()).replace('\u00a0', ' ')).toBe(text);
      // India is 5 hours and 30 minutes ahead.
      expect(indiaTime(new Date(Date.UTC(2026, 11, 7, h, m) - 5.5 * 3_600_000).toISOString())).toEqual({ day: '2026-12-07', time: text.replace(' ', '\u00a0') });
    }
  });

  it('texts with a date use the same form in every language', () => {
    for (const m of [en, hi, gu]) expect(policyVersionText(m, { number: 2, publishedOn: '2026-12-12' })).toMatch(/ 2 · 12\/12\/2026$/);
  });

  it('no screen formats a date by itself: only lib/date.ts', () => {
    const own = files(src).filter((f) => /toLocale(Date|Time)?String\(|DateTimeFormat/.test(readFileSync(f, 'utf8')));
    expect(own.map((f) => path.relative(src, f))).toEqual([path.join('lib', 'date.ts')]);
  });

  it('nobody writes a time by himself, and no text has one with 24 hours: website, panels, exports and emails', () => {
    const api = path.join(src, '..', '..', 'api', 'src');
    const all = [...files(src), ...files(api).filter((f) => !f.includes(`${path.sep}generated${path.sep}`))].map((f) => ({ f, text: readFileSync(f, 'utf8') }));
    const own = all.filter(({ text }) => /get(UTC)?Minutes\(|slice\(11|hour12|hourCycle|timeStyle|toLocaleTimeString/.test(text)).map(({ f }) => path.relative(src, f));
    expect(own).toEqual([path.join('lib', 'date.ts')]);
    const texts = JSON.stringify([en, hi, gu]).match(/\b\d{1,2}:[0-5]\d\b(?!\s?(AM|PM))/g);
    expect(texts).toBeNull();
  });

  it('days of a calendar: over the end of a month and a year, weeks from Monday, names in every language', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect([mondayOf('2026-12-24'), mondayOf('2026-12-27'), mondayOf('2026-12-28')]).toEqual(['2026-12-21', '2026-12-21', '2026-12-28']);
    expect(dayDate('2026-12-07')).toBe('07/12/2026');
    expect([weekdayName('2026-12-24', 'en', 'long'), monthName('2026-12-24', 'en', 'short')]).toEqual(['Thursday', 'Dec']);
    for (const locale of ['hi', 'gu']) expect(weekdayName('2026-12-24', locale, 'short') + monthName('2026-12-24', locale, 'long')).not.toMatch(/[a-z]/i);
  });

  it('today is the day in India, also when it is still yesterday in London', () => {
    vi.useFakeTimers({ now: new Date('2026-12-24T18:31:00Z') });
    expect(todayDay()).toBe('2026-12-25');
    vi.useRealTimers();
  });
});
