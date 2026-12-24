import { describe, expect, it } from 'vitest';
import { dayPart } from './DayScene';

describe('dayPart', () => {
  it('sunrise from 5, high sun from 12, sunset from 17, moon from 19', () => {
    const at = [0, 4, 5, 11, 12, 16, 17, 18, 19, 23].map(dayPart);
    expect(at).toEqual(['night', 'night', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'night', 'night']);
  });
});
