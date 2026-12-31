/** Events the server sends on the live line (apps/api/src/live/live-events.ts). */
export type LiveEvent = 'session' | 'account' | 'approvals' | 'listings' | 'enquiries' | 'agreements' | 'tickets' | 'notices' | 'news' | 'payments';
const EVENTS: LiveEvent[] = ['session', 'account', 'approvals', 'listings', 'enquiries', 'agreements', 'tickets', 'notices', 'news', 'payments'];

/** Window event: the open list / page should ask the server again (live event, back to the app, or the 30-second check). */
export const REFRESH_EVENT = 'aangan:refresh';

/**
 * Live sync (owner rule 17 Dec, CLAUDE.md section 20): keeps the live line open while the panel is open. `onEvent` =
 * something changed, ask the normal API again. `onWorking(true)` only after the server's "ready" event arrived (proof
 * that events come through every proxy); `false` when the line dropped (the browser opens it again by itself after
 * 5 s). While it is not working, the screen keeps its 30-second check.
 */
let held = 0;
/**
 * This screen itself ended the login and shows a goodbye message (account delete: "Delete request sent" + OK): its own
 * "session" event must not take the person away before they read it. Returns the release (on failure).
 */
export function holdLiveLogout(): () => void {
  held++;
  let released = false;
  return () => {
    if (!released) held--;
    released = true;
  };
}

export function openLiveLine(onEvent: (event: LiveEvent) => void, onWorking: (working: boolean) => void): () => void {
  if (typeof EventSource === 'undefined') return () => undefined;
  const line = new EventSource('/api/v1/live');
  line.addEventListener('ready', () => onWorking(true));
  line.addEventListener('error', () => {
    onWorking(false);
    // Closed for good (the login ended): the screen checks the login now instead of waiting.
    if (line.readyState === EventSource.CLOSED && held === 0) onEvent('session');
  });
  for (const name of EVENTS) line.addEventListener(name, () => held === 0 && onEvent(name));
  return () => line.close();
}
