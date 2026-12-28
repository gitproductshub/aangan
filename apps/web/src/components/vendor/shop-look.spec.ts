import { describe, expect, it } from 'vitest';
import { indiaNow, minuteText, weekdayText } from '../../lib/date';
import { openNow } from './shop-look';

describe('the hours of a shop (Phase 8.1)', () => {
  it('open or closed now, in India', () => {
    const shop = { opensAt: 570, closesAt: 1200, closedDays: [0] };
    expect([570, 1199, 569, 1200].map((minutes) => openNow(shop, { weekday: 1, minutes }))).toEqual([true, true, false, false]);
    expect(openNow(shop, { weekday: 0, minutes: 600 })).toBe(false);
    expect(openNow({ opensAt: null, closesAt: null, closedDays: [] }, { weekday: 1, minutes: 600 })).toBeNull();
    // Sunday 8 PM in London is Monday in India.
    expect(indiaNow(Date.parse('2026-12-27T20:00:00Z'))).toEqual({ weekday: 1, minutes: 90 });
  });
  it('times with AM and PM, days in the language of the page', () => {
    expect([0, 570, 720, 1440].map(minuteText)).toEqual(['12:00\u00a0AM', '9:30\u00a0AM', '12:00\u00a0PM', '12:00\u00a0AM']);
    expect([0, 1, 6].map((d) => weekdayText(d, 'en'))).toEqual(['Sunday', 'Monday', 'Saturday']);
  });
});
