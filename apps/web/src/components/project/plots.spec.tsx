import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES } from '../../i18n/messages';
import { renderWithPrefs } from '../../test-utils';
import { PlotMap } from './PlotMap';
import { type Plot, plotRows, sizeText } from './plots';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);
const plot = (name: string, status: Plot['status'] = 'AVAILABLE', area: number | null = 1800): Plot => ({ name, status, area });
const show = (plots: Plot[], more: object = {}) => renderWithPrefs(<PlotMap plots={plots} {...more} />);

describe('the map of the plots', () => {
  it('rows as they stand on the land, 2 before 10; numbers alone are one row', () => {
    const names = (of: Plot[]) => plotRows(of).map(({ row, plots }) => [row, plots.map((p) => p.name)]);
    expect(names(['B-1', 'A-10', 'A-2', 'A-1'].map((n) => plot(n)))).toEqual([['A', ['A-1', 'A-2', 'A-10']], ['B', ['B-1']]]);
    expect(names(['12', '3', '1A'].map((n) => plot(n)))).toEqual([['', ['1A', '3', '12']]]);
    expect(names(['East 2', 'East 1', 'Corner'].map((n) => plot(n)))).toEqual([['', ['Corner']], ['East', ['East 1', 'East 2']]]);
  });
  it('a plot is said in square yards, everything else in square feet', () => {
    expect(sizeText('PLOT', 1800, MESSAGES.en.project)).toBe('200 sq yd');
    expect(sizeText('PLOT', 1000, MESSAGES.en.project)).toBe('111.1 sq yd');
    expect(sizeText('SHOP', 1800, MESSAGES.en.project)).toBe('1,800 sq ft');
  });
  it('says number, size and status in words, never only with a colour; on the website nothing can be tapped', () => {
    show([plot('A-1'), plot('A-2', 'BOOKED'), plot('A-3', 'SOLD', null)]);
    for (const label of ['Plot A-1, 200 sq yd, Free', 'Plot A-2, 200 sq yd, Booked', 'Plot A-3, Sold']) expect(screen.getByRole('img', { name: label })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('region', { name: 'Row A' })).toBeTruthy();
  });
  it('his own map: a tap opens the plot; a tap in the legend: the others step back', () => {
    const onPick = vi.fn();
    show([plot('A-1'), plot('A-2', 'SOLD')], { onPick });
    fireEvent.click(screen.getByRole('button', { name: 'Plot A-2, 200 sq yd, Sold' }));
    expect(onPick).toHaveBeenCalledWith(plot('A-2', 'SOLD'));
    const first = screen.getByRole('button', { name: /A-1/ });
    expect(first.dataset.dim).toBeUndefined();
    fireEvent.click(screen.getByRole('button', { name: 'Sold 1' }));
    expect(first.dataset.dim).toBe('true');
  });
  it('a long one shows the first 60, then all', () => {
    show(Array.from({ length: 90 }, (_, i) => plot(`A-${i + 1}`)));
    const row = screen.getByRole('region', { name: 'Row A' });
    expect(within(row).getAllByRole('img')).toHaveLength(60);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 90 plots' }));
    expect(within(row).getAllByRole('img')).toHaveLength(90);
  });
});
