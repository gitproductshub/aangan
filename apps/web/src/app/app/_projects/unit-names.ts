import { unitAnswerOk, UNITS } from '@aangan/validation';

/** How the numbers of many units are made: floor by floor (A-101 ... A-804), in a row (S-1 ... S-20), or only one that is typed. */
export type NamesHow = 'floors' | 'row' | 'one';
export interface NamesAsk {
  how: NamesHow;
  block: string;
  from: number | null;
  to: number | null;
  /** On each floor. */
  each: number | null;
  one: string;
}
/** null = the answers do not make a list yet; more than UNITS.once = too many at once. */
export function unitNames({ how, block, from, to, each, one }: NamesAsk): string[] | null {
  if (how === 'one') return unitAnswerOk('name', one.trim()) ? [one.trim()] : null;
  if (from === null || to === null || to < from || (how === 'floors' && !each)) return null;
  const many = (to - from + 1) * (how === 'floors' ? (each ?? 0) : 1);
  if (many > UNITS.once) return Array<string>(many).fill('');
  const before = block.trim() ? `${block.trim()}-` : '';
  const names = Array.from({ length: to - from + 1 }, (_, i) => from + i).flatMap((n) => (how === 'row' ? [`${before}${n}`] : Array.from({ length: each ?? 0 }, (_, i) => `${before}${n || 'G'}${String(i + 1).padStart(2, '0')}`)));
  return names.every((name) => unitAnswerOk('name', name)) ? names : null;
}
