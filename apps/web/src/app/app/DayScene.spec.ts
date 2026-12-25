import { describe, expect, it } from 'vitest';
import { dayPart, greetingAt } from './DayScene';

describe('dayPart', () => {
  it('first light from 5, morning from 7, high sun from 12, sunset from 17, moon from 19', () => {
    const at = [0, 4, 5, 6, 7, 11, 12, 16, 17, 18, 19, 23].map(dayPart);
    expect(at).toEqual(['night', 'night', 'dawn', 'dawn', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night', 'night']);
  });
});

// Owner, 25/12/2026: at 2 at night it said "Good morning".
describe('greetingAt', () => {
  it('late night until 5, morning until 12, afternoon until 17, evening until 21, then night', () => {
    const at = [0, 2, 4, 5, 11, 12, 16, 17, 20, 21, 23].map(greetingAt);
    expect(at).toEqual(['late', 'late', 'late', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night', 'night']);
  });
});
