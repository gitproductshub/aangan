import { textProblem } from '@aangan/validation';
import type { Locale } from '../i18n/config';

/** Words that Super Admin wrote in another way (Phase 10.11), by their key in the language files: "site.how.0.1". */
export type Changed = Record<Locale, Record<string, string>>;
export const NO_CHANGE: Changed = { en: {}, hi: {}, gu: {} };
type Tree = Record<string, unknown>;

/** The new words at their place; the rest stays the same object. undefined = no text of ours stands there. */
function put(node: unknown, rest: string, text: string): unknown {
  if (typeof node !== 'object' || node === null) return undefined;
  const tree = node as Tree;
  const set = (key: string, value: unknown): unknown => (value === undefined ? undefined : Array.isArray(node) ? node.map((old: unknown, i) => (String(i) === key ? value : old)) : { ...tree, [key]: value });
  if (Object.hasOwn(tree, rest)) {
    const was = tree[rest];
    // Never a text that does not fit here: a place to fill in that is missing would show nothing where a price belongs.
    if (typeof was !== 'string' || textProblem(was, text)) return undefined;
    // "I agree to the " stands before a link: its space at the end stays.
    return set(rest, was.slice(0, was.length - was.trimStart().length) + text + was.slice(was.trimEnd().length));
  }
  // Some keys have a dot in themselves ("words.change").
  const key = Object.keys(tree).find((k) => rest.startsWith(`${k}.`));
  return key === undefined ? undefined : set(key, put(tree[key], rest.slice(key.length + 1), text));
}

/** The language file with the changed words in it. A key that is gone, or words that do not fit there any more, count for nothing. */
export function withChanges<T extends object>(texts: T, changed: Record<string, string>): T {
  let now: unknown = texts;
  for (const [key, text] of Object.entries(changed)) now = put(now, key, text) ?? now;
  return now as T;
}

/** Every text of a language file with its key. */
export function allTexts(node: unknown, key = ''): [key: string, text: string][] {
  if (typeof node === 'string') return [[key, node]];
  if (typeof node !== 'object' || node === null) return [];
  return Object.entries(node).flatMap(([k, v]) => allTexts(v, key ? `${key}.${k}` : k));
}
