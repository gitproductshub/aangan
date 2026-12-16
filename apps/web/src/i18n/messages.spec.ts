import { describe, expect, it } from 'vitest';
import { fill, LOCALES } from './config';
import { MESSAGES } from './messages';

type Value = string | Value[] | Tree;
type Tree = { [key: string]: Value };

function shape(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix + key;
    if (typeof value === 'string') return [path];
    if (Array.isArray(value)) return [`${path}[${value.length}]`];
    return shape(value, `${path}.`);
  });
}

/** Every text with its key. Texts around a link (keys ending in Pre / Post) may be empty in some languages. */
function texts(value: Value, key = ''): [string, string][] {
  if (typeof value === 'string') return [[key, value]];
  if (Array.isArray(value)) return value.flatMap((v) => texts(v, key));
  return Object.entries(value).flatMap(([k, v]) => texts(v, k));
}

describe('language files (en / hi / gu)', () => {
  const english = shape(MESSAGES.en as unknown as Tree);

  it.each(LOCALES)('%s has exactly the same keys as English', (locale) => {
    expect(shape(MESSAGES[locale] as unknown as Tree)).toEqual(english);
  });

  it.each(LOCALES)('%s has no empty text', (locale) => {
    for (const [key, text] of texts(MESSAGES[locale] as unknown as Tree)) {
      if (!/(Pre|Post)$/.test(key)) expect(text.trim(), key).not.toBe('');
    }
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
