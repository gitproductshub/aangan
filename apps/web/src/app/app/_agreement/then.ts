/** Links that come by WhatsApp: "Add a property for me" (Phase 3.9), one property (Phase 3.10), and an agreement that another broker sent (Phase 5.6); and a project on the website whose brochure needs the login (Phase 6.3), or whose papers he wants to see (Phase 7.6), the shop of a vendor (Phase 8.3), or one who wants to invest or has land (Phase 7.7), or the Home Setup Package (Phase 8.6). */
const LINKS = /^\/(app\/(add-for\/[A-Za-z0-9]+|home-setup|(find|find\/projects|find\/vendors|agreements|locker|invest|partner)\/[0-9a-f-]{36})|projects\/[0-9a-f-]{36})$/;
const THEN = 'aangan:then';
const TAPPED = 'aangan:tapped';
/** What somebody tapped on the page of a property on the website (Phase 4.5): it goes on by itself once he is in the panel. */
const TAPS = ['number', 'save', 'report'] as const;
export type Tap = (typeof TAPS)[number];

/** Logged out: the link opens again after the login (CustomerHome). Only these links, only in this tab. */
export const rememberThen = (): void => rememberPage(window.location.pathname);
export function rememberPage(path: string): void {
  if (LINKS.test(path)) window.sessionStorage.setItem(THEN, path);
}
export function takeThen(): string | null {
  const path = window.sessionStorage.getItem(THEN);
  window.sessionStorage.removeItem(THEN);
  return path && LINKS.test(path) ? path : null;
}

export const rememberTap = (id: string, tap: Tap): void => window.sessionStorage.setItem(TAPPED, `${id} ${tap}`);
/** Once, and only for this property. */
export function takeTap(id: string): Tap | null {
  const kept = window.sessionStorage.getItem(TAPPED);
  window.sessionStorage.removeItem(TAPPED);
  return TAPS.find((tap) => kept === `${id} ${tap}`) ?? null;
}
