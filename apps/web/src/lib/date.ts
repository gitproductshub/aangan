const two = (n: number) => String(n).padStart(2, '0');

/** Every date in the product, in all three languages: "17/12/2026" (owner rule 22/12/2026, CLAUDE.md section 3). */
export function dateText(iso: string): string {
  const at = new Date(iso);
  return `${two(at.getDate())}/${two(at.getMonth() + 1)}/${at.getFullYear()}`;
}

/** "09:42", 24 hours. */
export function timeText(iso: string): string {
  const at = new Date(iso);
  return `${two(at.getHours())}:${two(at.getMinutes())}`;
}

/* Days of a calendar: "2026-12-24", counted in UTC so that no time zone or clock change moves one. */
const at = (day: string) => new Date(`${day}T00:00:00Z`);
const named = (day: string, locale: string, part: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...part, timeZone: 'UTC' }).format(at(day));
/** Today in India, where Aangan works, wherever the screen is. */
export const todayDay = (): string => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
/** A meeting at a place: day and hour in India, also on a phone in another country. */
export function indiaTime(iso: string): { day: string; time: string } {
  const there = new Date(Date.parse(iso) + 5.5 * 3_600_000).toISOString();
  return { day: there.slice(0, 10), time: there.slice(11, 16) };
}
export function addDays(day: string, n: number): string {
  const to = at(day);
  to.setUTCDate(to.getUTCDate() + n);
  return to.toISOString().slice(0, 10);
}
/** The Monday of its week. */
export const mondayOf = (day: string): string => addDays(day, -((at(day).getUTCDay() + 6) % 7));
/** "24/12/2026" of a calendar day. */
export const dayDate = (day: string): string => day.split('-').reverse().join('/');
/** What is typed as a day, with its lines put in by themselves: "15042026" becomes "15/04/2026". */
export const typeDay = (text: string): string => [text.replace(/\D/g, '').slice(0, 2), text.replace(/\D/g, '').slice(2, 4), text.replace(/\D/g, '').slice(4, 8)].filter(Boolean).join('/');
/** "15/04/2026" as a calendar day; anything else stays wrong for the check that follows. */
export const dayOf = (text: string): string => text.split('/').reverse().join('-');
/** "Thursday" / "Thu", "December" / "Dec" in the language of the page: the names in a calendar, never in a date. */
export const weekdayName = (day: string, locale: string, length: 'long' | 'short'): string => named(day, locale, { weekday: length });
export const monthName = (day: string, locale: string, length: 'long' | 'short' | 'narrow'): string => named(day, locale, { month: length });
