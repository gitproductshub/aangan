import { describe, expect, it } from 'vitest';
import { fill, LOCALES } from './config';
import { MESSAGES } from './messages';

type Tree = { [key: string]: string | string[] | Tree };

function shape(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix + key;
    if (typeof value === 'string') return [path];
    if (Array.isArray(value)) return [`${path}[${value.length}]`];
    return shape(value, `${path}.`);
  });
}

function texts(tree: Tree): string[] {
  return Object.values(tree).flatMap((v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v : texts(v)));
}

describe('language files (en / hi / gu)', () => {
  const english = shape(MESSAGES.en as unknown as Tree);

  it.each(LOCALES)('%s has exactly the same keys as English', (locale) => {
    expect(shape(MESSAGES[locale] as unknown as Tree)).toEqual(english);
  });

  it.each(LOCALES)('%s has no empty text', (locale) => {
    for (const text of texts(MESSAGES[locale] as unknown as Tree)) expect(text.trim()).not.toBe('');
  });

  it('Hindi and Gujarati are really translated (not English copies)', () => {
    expect(MESSAGES.hi.common.language).not.toBe(MESSAGES.en.common.language);
    expect(MESSAGES.gu.common.language).not.toBe(MESSAGES.en.common.language);
  });
});

describe('fill', () => {
  it('puts values into a text', () => {
    expect(fill(MESSAGES.en.pagination.pageOf, { a: 2, b: 5 })).toBe('Page 2 of 5');
    expect(fill(MESSAGES.hi.pagination.pageOf, { a: 2, b: 5 })).toBe('पेज 2 / 5');
  });

  it('keeps unknown placeholders', () => {
    expect(fill('Hi {name}', {})).toBe('Hi {name}');
  });
});
