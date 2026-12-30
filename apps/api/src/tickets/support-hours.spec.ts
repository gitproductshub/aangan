import { isPrivatePage, isTicketText, pageForSupport, SUPPORT, supportDue, supportOpen, supportTime } from '@aangan/validation';
import { describe, expect, it } from 'vitest';

/** The clock of India as a moment. 28/12/2026 is a Monday. */
const at = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`);

describe('Support hours: Monday to Saturday, 10:00 AM to 7:00 PM (owner, 28/12/2026)', () => {
  it('open and closed', () => {
    expect(supportOpen(at('2026-12-28', '10:00'))).toBe(true);
    expect(supportOpen(at('2026-12-28', '18:59'))).toBe(true);
    for (const [day, time] of [['2026-12-28', '09:59'], ['2026-12-28', '19:00'], ['2026-12-27', '12:00'], ['2026-12-28', '00:10']] as const) expect(supportOpen(at(day, time))).toBe(false);
    expect(supportOpen(at('2027-01-02', '12:00'))).toBe(true);
  });

  it('the clock runs only while support is open', () => {
    const due = (day: string, time: string, hours: number) => supportDue(at(day, time), hours).getTime();
    expect(due('2026-12-28', '11:00', 2)).toBe(at('2026-12-28', '13:00').getTime());
    // 6:00 PM + 2 hours = 11:00 AM the next morning; the same from the night.
    expect(due('2026-12-28', '18:00', 2)).toBe(at('2026-12-29', '11:00').getTime());
    expect(due('2026-12-28', '23:30', 2)).toBe(at('2026-12-29', '12:00').getTime());
    expect(due('2026-12-28', '03:00', 2)).toBe(at('2026-12-28', '12:00').getTime());
    // Over the Sunday.
    expect(due('2027-01-02', '18:00', 2)).toBe(at('2027-01-04', '11:00').getTime());
    // 24 support hours = two full days of 9 hours and 6 more.
    expect(due('2026-12-28', '10:00', 24)).toBe(at('2026-12-30', '16:00').getTime());
    expect(due('2026-12-28', '10:00', 9)).toBe(at('2026-12-28', '19:00').getTime());
  });

  it('an ordinary ticket: by the same time on the next working day (owner, 30/12/2026)', () => {
    const due = (day: string, time: string) => supportDue(at(day, time), SUPPORT.answer.NORMAL).getTime();
    expect(due('2026-12-28', '15:00')).toBe(at('2026-12-29', '15:00').getTime());
    // Saturday: Monday. Written at night: before the end of the next working day.
    expect(due('2027-01-02', '11:30')).toBe(at('2027-01-04', '11:30').getTime());
    expect(due('2026-12-28', '22:00')).toBe(at('2026-12-29', '19:00').getTime());
  });

  it('the time that is left until then: the other way round', () => {
    const left = (a: [string, string], b: [string, string]) => supportTime(at(...a), at(...b)) / 3_600_000;
    expect(left(['2026-12-28', '18:00'], ['2026-12-29', '11:00'])).toBe(2);
    expect(left(['2026-12-28', '10:00'], ['2026-12-30', '16:00'])).toBe(24);
    expect(left(['2027-01-02', '18:00'], ['2027-01-04', '11:00'])).toBe(2);
    expect(left(['2027-01-02', '20:00'], ['2027-01-04', '09:00'])).toBe(0);
    expect(left(['2026-12-29', '11:00'], ['2026-12-28', '11:00'])).toBe(0);
  });
});

describe('What of the page goes to support', () => {
  it('no number of a thing, nothing behind "?", nothing that is not an address', () => {
    expect(pageForSupport('/app/listings/01992000-0000-7000-8000-000000000301?q=Ramesh#x')).toBe('/app/listings/...');
    expect(pageForSupport('/property/2-bhk-flat-zanzarda-road-01992000')).toBe('/property/...');
    expect(pageForSupport('/app')).toBe('/app');
    for (const wrong of ['javascript:x', 'https://x.example', '/app/<b>', undefined, '']) expect(pageForSupport(wrong)).toBeNull();
  });
  it('private pages: only their name', () => {
    expect(pageForSupport('/app/diary/contacts/ramesh')).toBe('/app/diary');
    expect(pageForSupport('/app/projects/01992000/money/ramesh')).toBe('/app/projects/.../money');
    for (const page of ['/app/diary', '/app/customers/7', '/app/deals', '/app/land/add', '/app/projects/.../locker', '/app/agreements', '/app/reports']) expect(isPrivatePage(page)).toBe(true);
    for (const page of ['/app', '/app/listings', '/app/projects/7', '/app/landing']) expect(isPrivatePage(page)).toBe(false);
  });
  it('the words: 5 to 2,000 characters', () => {
    expect([isTicketText('abcd'), isTicketText('  abcd  '), isTicketText('abcde'), isTicketText('x'.repeat(2001)), isTicketText(null)]).toEqual([false, false, true, false, false]);
  });
});
