/**
 * The first panel screen of this visit is the end of "Back" (owner rule 23/12/2026): behind it lie the login page or the
 * website, which must not appear while the member is logged in. That screen gets two history entries: a marked one below
 * and a normal one on top. Back through the panel works as always; only the last Back lands on the marked entry, and
 * `BackGuard` then asks "Log out?".
 */
const MARK = 'aanganFirst';
const STORE = 'aangan_first';

export const isFirstScreen = (state: unknown): boolean => typeof state === 'object' && state !== null && MARK in state;

/** The normal entry on top of the marked one (again), so the next Back asks again. */
export function standOnTop(): void {
  window.history.pushState(null, '');
}

/** The marked entry is still somewhere behind this screen (a reload, or back from Terms): no second one is needed. */
function markedBefore(): boolean {
  const key = sessionStorage.getItem(STORE);
  if (key === null) return false;
  // Older browsers cannot look at their history; there the note in this tab must do.
  if (!('navigation' in window) || !window.navigation?.currentEntry) return true;
  const now = window.navigation.currentEntry.index;
  return window.navigation.entries().some((e) => e.key === key && e.index < now);
}

export function markFirstScreen(): void {
  if (!isFirstScreen(window.history.state)) {
    if (markedBefore()) return;
    window.history.replaceState({ ...window.history.state, [MARK]: true }, '');
    sessionStorage.setItem(STORE, ('navigation' in window && window.navigation?.currentEntry?.key) || 'marked');
  }
  standOnTop();
}

/** On the login screen: the next login starts a new visit with its own first screen. */
export function forgetFirstScreen(): void {
  sessionStorage.removeItem(STORE);
}
