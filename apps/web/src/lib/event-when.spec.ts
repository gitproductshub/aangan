import { describe, expect, it } from 'vitest';
import { eventWhen } from './event-when';

describe('when an event is (Phase 10.13)', () => {
  it('days and hours in India; an offer has only days', () => {
    const expo = { kind: 'EXPO', startsAt: '2027-01-05T04:30:00.000Z', endsAt: '2027-01-07T12:30:00.000Z' } as const;
    expect(eventWhen(expo).replaceAll('\u00a0', ' ')).toBe('05/01/2027 – 07/01/2027, 10:00 AM – 6:00 PM');
    expect(eventWhen({ ...expo, endsAt: '2027-01-05T07:30:00.000Z' }).replaceAll('\u00a0', ' ')).toBe('05/01/2027, 10:00 AM – 1:00 PM');
    expect(eventWhen({ kind: 'OFFER', startsAt: '2027-01-04T18:30:00.000Z', endsAt: '2027-01-05T18:29:59.000Z' })).toBe('05/01/2027');
  });
});
