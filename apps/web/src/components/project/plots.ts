import type { ProjectKind, UnitState } from '@aangan/validation';
import { fill } from '../../i18n/config';
import type { Messages } from '../../i18n/en';
import { numberText } from '../../lib/money';

/** One plot on the map (apps/api/src/projects/unit-view.ts `plotsOf`). */
export interface Plot {
  name: string;
  /** In square feet, like every size of a unit. */
  area: number | null;
  status: UnitState;
}
/** Land is said in square yards (vaar) here; a unit keeps square feet. */
export const YARD = 9;
export const yards = (area: number): number => Math.round((area / YARD) * 10) / 10;
/** "200 sq yd" of a plot, "950 sq ft" of everything else. */
export const sizeText = (kind: ProjectKind, area: number, t: Messages['project']): string => (kind === 'PLOT' ? fill(t.sqyd, { n: numberText(yards(area)) }) : fill(t.sqft, { n: numberText(area) }));

const order = new Intl.Collator('en', { numeric: true });
/** The rows of the map: "A-1", "A-2" stand together under "A"; only numbers = one row without a name. */
export function plotRows<T extends Plot>(plots: readonly T[]): { row: string; plots: T[] }[] {
  const rows = new Map<string, T[]>();
  for (const plot of [...plots].sort((a, b) => order.compare(a.name, b.name))) {
    const row = /^(.*?)[\s./-]*\d[^\s-]*$/u.exec(plot.name)?.[1]?.trim() ?? '';
    rows.set(row, [...(rows.get(row) ?? []), plot]);
  }
  return [...rows].map(([row, own]) => ({ row, plots: own }));
}
