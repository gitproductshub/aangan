import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fill, LOCALES } from './config';
import { MESSAGES, PANEL_TEXTS, publicTexts } from './messages';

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

describe('the website, the login and the registration do without the texts of the panels (Phase 4.6)', () => {
  const src = path.join(import.meta.dirname, '..');
  const isFile = (file: string) => /\.tsx?$/.test(file) && existsSync(file);
  /** Every file that is loaded with a page outside /app. */
  const files = new Set<string>();
  const follow = (file: string) => {
    if (files.has(file) || file.includes(`${path.sep}i18n${path.sep}`)) return;
    files.add(file);
    for (const [line, target = ''] of readFileSync(file, 'utf8').matchAll(/^.*(?:from |import\()'(\.[^']+)'/gm)) {
      const found = ['', '.ts', '.tsx'].map((end) => path.join(path.dirname(file), target + end)).find(isFile);
      if (found && !line.startsWith('import type')) follow(found);
    }
  };
  for (const file of readdirSync(path.join(src, 'app'), { recursive: true, encoding: 'utf8' })) {
    if (/(^|\/)(page|layout|error|global-error|not-found)\.tsx$/.test(file) && !/^(app|design)\//.test(file)) follow(path.join(src, 'app', file));
  }
  // Loaded along with something else, its own words are only shown in the panels.
  const PANEL_ONLY = ['app/app/_admin/member-types.ts'];

  /** The same word, but inside a part the page has: `site.search`, `property.deal`, `otp.network`, `site.book`. Looked at one by one. */
  const SAME_WORD: Record<string, string> = { 'components/property/PropertyLook.tsx': 'deal', 'components/project/ProjectLook.tsx': 'plans', 'lib/otp-errors.ts': 'network', 'app/(site)/_site/AdBanner.tsx': 'book', 'app/(site)/_site/SearchBox.tsx': 'search' };

  it('no file of such a page takes one', () => {
    expect(files.size).toBeGreaterThan(80);
    const wrong = [...files]
      .filter((file) => !PANEL_ONLY.includes(path.relative(src, file)))
      .filter((file) => {
        const code = readFileSync(file, 'utf8');
        const parts = PANEL_TEXTS.filter((part) => part !== SAME_WORD[path.relative(src, file)]).join('|');
        return new RegExp(`(messages|useMessages\\(\\)|\\bt|\\bm)\\??\\.(${parts})\\b`).test(code) || new RegExp(`\\{[^{}=]*\\b(${parts})\\b[^{}=]*\\} = [^;\\n]*(messages|useMessages\\(\\))`).test(code);
      })
      .map((file) => path.relative(src, file));
    expect(wrong).toEqual([]);
  });

  it('a part that no such page takes is on the list: else every visitor of the website loads it', () => {
    const code = [...files].filter((file) => !PANEL_ONLY.includes(path.relative(src, file))).map((file) => readFileSync(file, 'utf8')).join('\n');
    const left = Object.keys(MESSAGES.en).filter((part) => !PANEL_TEXTS.includes(part));
    expect(left.filter((part) => !new RegExp(`(messages|useMessages\\(\\)|\\bt|\\bm|MESSAGES\\.\\w+|MESSAGES\\[[^\\]]+\\])\\??\\.${part}\\b`).test(code) && !new RegExp(`\\{[^{}=]*\\b${part}\\b[^{}=]*\\} = [^;\\n]*(essages)`).test(code)).map((part) => `${part} ${JSON.stringify((MESSAGES.gu as unknown as Tree)[part]).length}`)).toEqual([]);
  });

  it('they get all the others', () => {
    expect(Object.keys(publicTexts(MESSAGES.gu)).sort()).toEqual(Object.keys(MESSAGES.gu).filter((part) => !PANEL_TEXTS.includes(part)).sort());
  });
});
