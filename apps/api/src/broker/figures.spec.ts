import { describe, expect, it } from 'vitest';
import { monthOf, todayDay } from './figures.js';
import { spanOf } from './reports.service.js';

describe('The time a broker looks at (Phase 5.9)', () => {
  it('a day begins at midnight in India', () => {
    expect(todayDay(new Date('2026-12-26T18:29:00Z'))).toBe('2026-12-26');
    expect(todayDay(new Date('2026-12-26T18:30:00Z'))).toBe('2026-12-27');
  });

  it('months over the end of a year', () => {
    expect(monthOf('2026-12-31', 1)).toBe('2027-01-01');
    expect(monthOf('2026-01-31', -1)).toBe('2025-12-01');
  });

  it('today against yesterday, with six days in the chart', () => {
    const span = spanOf('today', '2027-01-02', 2027);
    expect(span).toMatchObject({ from: '2027-01-02', to: '2027-01-02', before: ['2027-01-01', '2027-01-01'] });
    expect(span.points.map(([a]) => a)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('this week from Monday against the same days of the last one, also on a Sunday', () => {
    expect(spanOf('week', '2026-12-26', 2026)).toMatchObject({ from: '2026-12-21', to: '2026-12-26', before: ['2026-12-14', '2026-12-19'] });
    expect(spanOf('week', '2026-12-27', 2026)).toMatchObject({ from: '2026-12-21', before: ['2026-12-14', '2026-12-20'] });
    expect(spanOf('week', '2026-12-26', 2026).points).toHaveLength(7);
  });

  it('this month against the same days of the last one, never past its end', () => {
    expect(spanOf('month', '2026-12-26', 2026)).toMatchObject({ from: '2026-12-01', before: ['2026-11-01', '2026-11-26'] });
    expect(spanOf('month', '2026-03-31', 2026).before).toEqual(['2026-02-01', '2026-02-28']);
    expect(spanOf('month', '2026-12-26', 2026).points[0]).toEqual(['2026-07-01', '2026-07-31']);
  });

  it('the running year against the same part of the last one, an old year against a whole one', () => {
    expect(spanOf('year', '2026-12-26', 2026)).toMatchObject({ from: '2026-01-01', to: '2026-12-26', before: ['2025-01-01', '2025-12-26'] });
    expect(spanOf('year', '2026-12-26', 2025)).toMatchObject({ from: '2025-01-01', to: '2025-12-31', before: ['2024-01-01', '2024-12-31'] });
  });
});
