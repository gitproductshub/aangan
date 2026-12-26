import { describe, expect, it } from 'vitest';
import { type NamesAsk, unitNames } from './unit-names';

const ask = (more: Partial<NamesAsk>): NamesAsk => ({ how: 'floors', block: 'A', from: 1, to: 2, each: 2, one: '', ...more });

describe('numbers of many units at once', () => {
  it('floor by floor, in a row, or one', () => {
    expect(unitNames(ask({}))).toEqual(['A-101', 'A-102', 'A-201', 'A-202']);
    expect(unitNames(ask({ from: 0, to: 0 }))).toEqual(['A-G01', 'A-G02']);
    expect(unitNames(ask({ from: 12, to: 12, each: 1, block: '' }))).toEqual(['1201']);
    expect(unitNames(ask({ how: 'row', block: 'S', from: 3, to: 5 }))).toEqual(['S-3', 'S-4', 'S-5']);
    expect(unitNames(ask({ how: 'one', one: ' B-7 ' }))).toEqual(['B-7']);
  });
  it('nothing as long as it is not whole or not right', () => {
    for (const more of [{ from: null }, { from: 5, to: 2 }, { each: null }, { each: 0 }, { how: 'one', one: '' }, { block: '<b>' }] as const) expect(unitNames(ask(more))).toBeNull();
    // Too many at once: how many it would be.
    expect(unitNames(ask({ to: 60, each: 10 }))).toHaveLength(600);
  });
});
