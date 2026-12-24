import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { en } from '../i18n/en';
import { gu } from '../i18n/gu';
import { hi } from '../i18n/hi';
import { addDays, dateText, dayDate, mondayOf, monthName, timeText, todayDay, weekdayName } from './date';
import { policyVersionText } from './policy';

const src = path.join(__dirname, '..');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.spec\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : [],
  );

describe('dates (owner rule 22/12/2026: 17/12/2026 everywhere)', () => {
  it('day / month / year with two digits; time with 24 hours', () => {
    const at = new Date(2026, 11, 7, 9, 5).toISOString();
    expect(dateText(at)).toBe('07/12/2026');
    expect(dateText(new Date(2027, 0, 31).toISOString())).toBe('31/01/2027');
    expect(timeText(at)).toBe('09:05');
  });

  it('texts with a date use the same form in every language', () => {
    for (const m of [en, hi, gu]) expect(policyVersionText(m, { number: 2, publishedOn: '2026-12-12' })).toMatch(/ 2 · 12\/12\/2026$/);
  });

  it('no screen formats a date by itself: only lib/date.ts', () => {
    const own = files(src).filter((f) => /toLocale(Date|Time)?String\(|DateTimeFormat/.test(readFileSync(f, 'utf8')));
    expect(own.map((f) => path.relative(src, f))).toEqual([path.join('lib', 'date.ts')]);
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
