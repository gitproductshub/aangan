const two = (n: number) => String(n).padStart(2, '0');

/** Every date in the product, in all three languages: "17/12/2026" (owner rule 22/12/2026, CLAUDE.md section 3). */
export function dateText(iso: string): string {
  const at = new Date(iso);
  return `${two(at.getDate())}/${two(at.getMonth() + 1)}/${at.getFullYear()}`;
}

/** "6:03 PM": every time in the product has 12 hours, the same in all three languages (owner rule 28/12/2026). Midnight = 12:00 AM, noon = 12:00 PM. */
const clock = (hours: number, minutes: number) => `${hours % 12 || 12}:${two(minutes)}\u00a0${hours < 12 ? 'AM' : 'PM'}`;
export function timeText(iso: string): string {
  const at = new Date(iso);
  return clock(at.getHours(), at.getMinutes());
}

/* Days of a calendar: "2026-12-24", counted in UTC so that no time zone or clock change moves one. */
const at = (day: string) => new Date(`${day}T00:00:00Z`);
const named = (day: string, locale: string, part: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...part, timeZone: 'UTC' }).format(at(day));
/** Today in India, where Aangan works, wherever the screen is. */
export const todayDay = (): string => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
/** A meeting at a place: day and time ("11:00 AM") in India, also on a phone in another country. */
export function indiaTime(iso: string): { day: string; time: string } {
  const there = new Date(Date.parse(iso) + 5.5 * 3_600_000);
  return { day: there.toISOString().slice(0, 10), time: clock(there.getUTCHours(), there.getUTCMinutes()) };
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
/** Opening hours are kept as minutes after midnight: 570 = "9:30 AM", 1440 = midnight. */
export const minuteText = (minutes: number): string => clock(Math.floor(minutes / 60) % 24, minutes % 60);
/** The weekday (0 = Sunday) and the minutes after midnight in India now. */
export function indiaNow(now = Date.now()): { weekday: number; minutes: number } {
  const there = new Date(now + 5.5 * 3_600_000);
  return { weekday: there.getUTCDay(), minutes: there.getUTCHours() * 60 + there.getUTCMinutes() };
}
/** "Sunday" of 0, in the language of the page. */
export const weekdayText = (weekday: number, locale: string, length: 'long' | 'short' = 'long'): string => weekdayName(`2023-01-0${weekday + 1}`, locale, length);
