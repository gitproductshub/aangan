/**
 * What the installed app opens with (owner rule 26/12/2026): the public website for somebody who is not logged in and for a customer, the own
 * panel for every other role. `/start` (app/start/route.ts) decides it from two cookies, without waiting for the API: is a session there, and
 * did a panel role use this browser last. The second one is only this hint; who somebody is the server says again on every request.
 */
export const PANEL_COOKIE = 'aangan_panel';
/** Marks a panel that `/start` opened: when the session turns out to be over, the website opens and not the login. */
export const START_MARK = '#start';

const YEAR = 365 * 24 * 60 * 60;

/** Called when the server said who is logged in. A test account of "Switch panel" changes nothing: it is Super Admin's browser. */
export function notePanelRole({ role, test }: { role: string; test?: boolean }): void {
  if (test) return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${PANEL_COOKIE}=1; Path=/; Max-Age=${role === 'CUSTOMER' ? 0 : YEAR}; SameSite=Lax${secure}`;
}

/** The panel was opened by the app itself; the mark goes out of the address when it stays open. */
export const startedHere = (): boolean => window.location.hash === START_MARK;
export function forgetStart(): void {
  // Straight to the browser: to the router it is the same page.
  if (startedHere()) History.prototype.replaceState.call(window.history, window.history.state, '', window.location.pathname);
}

/** The app is already open as an installed app (full screen, from the home screen). */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** An app that was installed before 26/12/2026 (an iPhone never changes it) still opens "/app" itself: it goes to "/start" now. */
export const oldStart = (): boolean => isInstalledApp() && window.history.length === 1 && window.location.pathname === '/app' && !startedHere();
