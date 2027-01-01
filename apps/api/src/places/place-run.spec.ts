import { describe, expect, it } from 'vitest';
import { allOfRun, backOfRun, dayOfRun } from './place-run.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = new Date('2026-12-01T10:00:00Z');
const at = (ms: number) => new Date(now.getTime() + ms);
const run = (until: Date | null, pendingId: string | null = null, keptUntil: Date | null = null) => ({ until, pendingId, keptUntil });

describe('a paid place, before and after the money was looked at', () => {
  it('runs for 24 hours at once, and is gone again when the money is not there', () => {
    const day = dayOfRun(run(null), 'a', now)!;
    expect(day).toEqual(run(at(DAY), 'a'));
    expect(backOfRun(day, 'a')).toEqual(run(null));
  });
  it('the money is there: all its days from the hour it began, also when it was found a day later', () => {
    expect(allOfRun(run(at(DAY), 'a'), 'a', now, 7, at(20 * HOUR))).toEqual({ run: run(at(7 * DAY)), from: now, until: at(7 * DAY) });
    // Nobody looked for 24 hours: it was off, and begins now.
    expect(allOfRun(run(null), 'a', now, 7, at(40 * HOUR)).run.until).toEqual(at(40 * HOUR + 7 * DAY));
  });
  it('renewed: no day of the old ones is lost, and none is given when the money is not there', () => {
    expect(dayOfRun(run(at(3 * DAY)), 'b', now)).toBeNull();
    expect(allOfRun(run(at(3 * DAY)), 'b', now, 7, now)).toEqual({ run: run(at(10 * DAY)), from: at(3 * DAY), until: at(10 * DAY) });
    const day = dayOfRun(run(at(5 * HOUR)), 'b', now)!;
    expect(day).toEqual(run(at(DAY), 'b', at(5 * HOUR)));
    expect(backOfRun(day, 'b')).toEqual(run(at(5 * HOUR)));
    expect(allOfRun(day, 'b', now, 7, at(12 * HOUR)).run.until).toEqual(at(5 * HOUR + 7 * DAY));
  });
  it('another payment does not touch what is looked at, and what it paid stays when the other one is not there', () => {
    const day = run(at(DAY), 'a');
    expect(backOfRun(day, 'b')).toBeNull();
    const both = allOfRun(day, 'b', now, 7, now).run;
    expect(both).toEqual(run(at(7 * DAY), 'a', at(7 * DAY)));
    expect(backOfRun(both, 'a')).toEqual(run(at(7 * DAY)));
  });
});
