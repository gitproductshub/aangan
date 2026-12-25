/** What stands in the rent papers. It is never sent anywhere. */
export interface RentPaper {
  owner: string;
  ownerPhone: string;
  ownerAddress: string;
  tenant: string;
  father: string;
  tenantPhone: string;
  tenantAddress: string;
  work: string;
  place: string;
  use: 'HOME' | 'WORK' | null;
  rent: number | null;
  deposit: number | null;
  /** DD/MM/YYYY as typed. */
  from: string;
  months: number | null;
  payDay: number | null;
  notice: number | null;
  people: number | null;
}
export type PaperKind = 'agreement' | 'police';
export type PaperText = 'owner' | 'ownerAddress' | 'tenant' | 'father' | 'tenantAddress' | 'work' | 'place';
/** How it starts: eleven months, rent by the 5th, one month notice, as it is usual here; everything can be changed. */
export const EMPTY: RentPaper = { owner: '', ownerPhone: '', ownerAddress: '', tenant: '', father: '', tenantPhone: '', tenantAddress: '', work: '', place: '', use: 'HOME', rent: null, deposit: null, from: '', months: 11, payDay: 5, notice: 1, people: null };

const two = (n: number) => String(n).padStart(2, '0');
/** Midnight UTC of "17/12/2026"; null when there is no such day. */
function read(text: string): Date | null {
  const [, d, m, y] = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(text) ?? [];
  if (!d || !m || !y) return null;
  const day = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return day.getUTCDate() === Number(d) && day.getUTCMonth() === Number(m) - 1 && Number(y) >= 1900 ? day : null;
}
const write = (day: Date) => `${two(day.getUTCDate())}/${two(day.getUTCMonth() + 1)}/${day.getUTCFullYear()}`;

/** A date that is typed: only digits, the "/" come by themselves. */
export const writeDate = {
  isDay: (text: string): boolean => read(text) !== null,
  type(next: string, before: string): string {
    const digits = next.replace(/\D/g, '').slice(0, 8);
    const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
    // While typing on, "17" becomes "17/"; while deleting it does not come back.
    return next.length > before.length && (digits.length === 2 || digits.length === 4) ? `${parts}/` : parts;
  },
  /** The last day: 11 months from 01/01/2027 end on 30/11/2027. */
  until(from: string, months: number | null): string {
    const start = read(from);
    if (!start || !months) return '';
    const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1));
    // From the 31st on a shorter month: its last day counts.
    const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
    if (start.getUTCDate() > last) end.setUTCDate(last);
    else end.setUTCDate(start.getUTCDate() - 1);
    return write(end);
  },
};
