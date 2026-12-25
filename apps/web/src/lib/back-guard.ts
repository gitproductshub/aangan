/**
 * Holds the Back button on a screen that must not be left by mistake (owner rules 17/12 and 23/12/2026): the last panel
 * screen ("Log out?") and the authenticator card ("Stop logging in?").
 *
 * A website cannot forbid Back; it can only have history entries of its own behind the screen. What makes it hold:
 * - LAYERS of them, not one: several quick Backs go further down before this code has run even once.
 * - A Back that lands on a layer is answered by going forward again, never by adding an entry: Chrome jumps over entries
 *   that a page added right after a Back without a touch in between.
 * - On Android also a CloseWatcher, which gets the Back button before the history does. It covers the time before the first
 *   touch, when Chrome jumps over all layers (just back from Google), and the open question itself.
 * Test it with the browser's own Back (`e2e/tests/back-button.ui.spec.ts`): a robot's Back does not follow these rules.
 */
interface CloseWatcher {
  onclose: (() => void) | null;
  destroy(): void;
}
declare global {
  interface Window {
    CloseWatcher?: new () => CloseWatcher;
  }
}

export type Guard = 'panel' | 'twoFactor';

const LAYERS = 10;
const FIELD = { panel: 'aanganFirst', twoFactor: 'aanganTwoFactor' } as const;

/** How many entries above this one the screen is (1 to LAYERS), or 0 when the entry is not a layer of this guard. */
export function stepsUp(guard: Guard, state: unknown): number {
  const steps = typeof state === 'object' && state !== null ? (state as Record<string, unknown>)[FIELD[guard]] : 0;
  return typeof steps === 'number' ? steps : 0;
}

const nav = () => ('navigation' in window && window.navigation?.currentEntry ? window.navigation : null);
const storeName = (guard: Guard) => `aangan_back_${guard}`;

/** Lowest and highest layer still behind this screen. Older browsers cannot look at their history: there the note must do. */
function layersBehind(guard: Guard): { there: boolean; lowest?: string } {
  const [lowest, highest] = (sessionStorage.getItem(storeName(guard)) ?? '').split(' ');
  if (!lowest) return { there: false };
  const n = nav();
  if (!n) return { there: true };
  const now = n.currentEntry!.index;
  const behind = (key?: string) => n.entries().some((e) => e.key === key && e.index < now);
  return { there: behind(highest), lowest: behind(lowest) ? lowest : behind(highest) ? highest : undefined };
}

/** Puts the layers under this screen; false when they are already behind it (a reload, or back from Terms). */
export function layLayers(guard: Guard): boolean {
  if (layersBehind(guard).there) return false;
  // Straight to the browser: the Next.js router must not follow entries that are all the same screen to it.
  const { pushState, replaceState } = History.prototype;
  const screen = { ...window.history.state };
  const layer = (steps: number) => ({ ...screen, [FIELD[guard]]: steps });
  const key = () => nav()?.currentEntry?.key ?? 'noted';
  replaceState.call(window.history, layer(LAYERS), '');
  const lowest = key();
  for (let steps = LAYERS - 1; steps > 0; steps--) pushState.call(window.history, layer(steps), '');
  sessionStorage.setItem(storeName(guard), `${lowest} ${key()}`);
  pushState.call(window.history, screen, '');
  return true;
}

/** Is there a page of this visit before the one that is open? Also false in an old browser, which cannot look at its history. */
export function pageBefore(): boolean {
  const n = nav();
  const highest = sessionStorage.getItem(storeName('panel'))?.split(' ')[1];
  const first = n?.entries().find((e) => e.key === highest)?.index;
  return first !== undefined && n!.currentEntry!.index > first + 1;
}

/** A new visit (the login screen): the next panel screen lays its own layers. */
export function forgetLayers(guard: Guard): void {
  sessionStorage.removeItem(storeName(guard));
}

let leaving: Promise<void> | null = null;
/** A layer is being passed on purpose (`dropLayers`): nobody pressed Back. */
export const isLeaving = (): boolean => leaving !== null;

/** Before the screen goes away for good: steps down under its layers, so Back on the next screen is not held by them. */
export function dropLayers(guard: Guard): Promise<void> {
  if (leaving) return leaving;
  const { lowest } = layersBehind(guard);
  forgetLayers(guard);
  const n = nav();
  if (!lowest || !n) return Promise.resolve();
  leaving = new Promise<void>((resolve) => {
    // The browser reports the step with a popstate. Only after it may the next screen open: the router would take a late
    // one for a Back and return to this screen. It never comes when the step is refused: then go on after a moment.
    const end = (e?: Event) => {
      e?.stopImmediatePropagation();
      window.removeEventListener('popstate', end, true);
      clearTimeout(late);
      if (stepsUp(guard, window.history.state) > 0) {
        // Next.js keeps its own note in the entry; only our mark goes.
        const rest = { ...window.history.state } as Record<string, unknown>;
        delete rest[FIELD[guard]];
        History.prototype.replaceState.call(window.history, rest, '');
      }
      leaving = null;
      resolve();
    };
    const late = setTimeout(end, 1000);
    window.addEventListener('popstate', end, true);
    const step = n.traverseTo(lowest);
    // Refused or overtaken by another step: `late` goes on.
    step.committed?.catch(() => undefined);
    step.finished?.catch(() => undefined);
  });
  return leaving;
}

/** Android's Back button goes to `onBack` and not to the history, until the returned function is called. */
export function watchAndroidBack(onBack: () => void): () => void {
  const Watcher = window.CloseWatcher;
  if (!Watcher || !/Android/i.test(navigator.userAgent)) return () => undefined;
  let watcher: CloseWatcher | null = null;
  let on = true;
  const start = () => {
    watcher = new Watcher();
    // One watcher takes one Back; the next one stands ready at once.
    watcher.onclose = () => {
      if (!on) return;
      start();
      onBack();
    };
  };
  start();
  return () => {
    on = false;
    watcher?.destroy();
  };
}
