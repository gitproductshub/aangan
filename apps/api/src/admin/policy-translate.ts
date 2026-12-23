import { POLICY_DOCS, type PolicySection, type PolicySide, policySideEmpty, policySideReady, type PolicyTexts } from '@aangan/validation';
import type { TargetLanguage } from '../translation/translation.types.js';

export const TARGETS: readonly TargetLanguage[] = ['hi', 'gu'];

type Both = Record<TargetLanguage, string>;
/** English line -> its Hindi and Gujarati. A heading and a point with the same words are two different lines. */
export type Known = Map<string, Both>;
const headingKey = (text: string) => `h:${text}`;
const pointKey = (text: string) => `p:${text}`;

/** A section with only its English; Hindi and Gujarati still to come. */
export const onlyEnglish = (en: PolicySide): PolicySection => ({ en, hi: { heading: '', points: [] }, gu: { heading: '', points: [] } });

/** The languages to fill in: only empty ones. What Super Admin wrote himself is never replaced, also when it is not complete yet. */
const emptyTargets = (s: PolicySection) => (policySideReady(s.en) ? TARGETS.filter((l) => policySideEmpty(s[l])) : []);

/**
 * Every line that already has its Hindi and Gujarati, so an unchanged line keeps its words and only new English is
 * translated. Of two sections with the same English line, the later one in `sections` counts.
 */
export function knownLines(sections: PolicySection[]): Known {
  const known: Known = new Map();
  for (const { en, hi, gu } of sections) {
    if (![en, hi, gu].every(policySideReady)) continue;
    known.set(headingKey(en.heading), { hi: hi.heading, gu: gu.heading });
    // The points belong together only when every language has the same number of them.
    if (hi.points.length !== en.points.length || gu.points.length !== en.points.length) continue;
    en.points.forEach((point, i) => known.set(pointKey(point), { hi: hi.points[i] ?? '', gu: gu.points[i] ?? '' }));
  }
  return known;
}

/** The same texts with every section filled whose lines are all known, and the English lines that are still missing. */
export function fillKnown(texts: PolicyTexts, known: Known): { texts: PolicyTexts; missing: string[] } {
  const missing = new Set<string>();
  const fillIn = (s: PolicySection): PolicySection => {
    const empty = emptyTargets(s);
    if (empty.length === 0) return s;
    const keys = [headingKey(s.en.heading), ...s.en.points.map(pointKey)];
    const unknown = keys.filter((k) => !known.has(k));
    unknown.forEach((k) => missing.add(k));
    if (unknown.length > 0) return s;
    const side = (l: TargetLanguage): PolicySide => {
      const [heading = '', ...points] = keys.map((k) => known.get(k)?.[l] ?? '');
      return { heading, points };
    };
    return { ...s, ...Object.fromEntries(empty.map((l) => [l, side(l)])) };
  };
  const [terms, privacy] = POLICY_DOCS.map((doc) => texts[doc].map(fillIn));
  return { texts: { terms: terms ?? [], privacy: privacy ?? [] }, missing: [...missing] };
}

/** `missing` lines of fillKnown() without their mark, to send to the translator. */
export const plainLines = (keys: string[]) => keys.map((k) => k.slice(2));
