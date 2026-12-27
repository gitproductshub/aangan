import type { MoneyFields, MoneyFor, MoneyWay } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { Messages } from '../../../i18n/en';

/** apps/api/src/developer/project-work.service.ts */
export interface MoneyLine extends MoneyFields {
  id: string;
}
type Worth = { n: number; worth: number };
export interface MoneyOverview {
  project: { id: string; name: string | null };
  plan: number | null;
  out: number;
  in: number;
  by: Record<MoneyWay, { what: MoneyFor; amount: number }[]>;
  units: Record<'SOLD' | 'BOOKED' | 'AVAILABLE', Worth> & { open: number };
}
export const RUPEE = 'M18 5H7h3a4 4 0 0 1 0 8H7l6 6M7 9h11';
export const WAY_TONE: Record<MoneyWay, BadgeTone> = { IN: 'ok', OUT: 'warn' };

export function workFail(code: string | undefined, { projectMoney: t, project }: Messages): string {
  return code === 'MONEY_GONE' ? t.wrong.GONE : code === 'MONEY_FULL' ? t.wrong.FULL : code === 'PROJECT_GONE' ? project.gone : t.wrong.OTHER;
}
