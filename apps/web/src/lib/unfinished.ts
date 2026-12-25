import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { isLeaving, watchAndroidBack } from './back-guard';

/**
 * Owner rule 24/12/2026, every role: Back in the middle of work (an open card where something is done, or a page with changes
 * that are not saved) never takes the screen away. It asks "Cancel this work?" first; only Yes stops it. A card that only
 * shows something is closed by Back, without a question (`useBackCloses`, owner 24/12/2026, second rule).
 *
 * Like `back-guard.ts` with history entries of its own, but only while there is work: LAYERS entries lie between the entry of
 * the page and the one the person is on. A Back lands on a layer and is answered by going forward again. When the work is over
 * the person goes back to the entry of the page, so the next Back is a normal one. Everything is read from the mark in the
 * entry itself (0 = on top, LAYERS = the page), so it also heals after a reload or a link, and needs no Navigation API.
 */
const LAYERS = 10;
const MARK = 'aanganWork';

export interface LeaveText {
  title: string;
  sub: string;
  stay: string;
  leave: string;
}
interface Work {
  /** What "Yes" does: closes the card, or 'page' = goes back to the page before. */
  leave: (() => void) | 'page';
  /** Back changes nothing now: a request is on its way, or the card asks something itself. */
  hold: boolean;
  /** Nothing can be lost any more ("Done" is on the screen): Back goes on without a question. */
  over: boolean;
  text?: LeaveText;
  /** When it was opened. */
  since?: number;
}
interface State {
  open: boolean;
  question: { text?: LeaveText } | null;
}

/** Everything that is being done now; the last one is on top. */
const works: { current: Work }[] = [];
const NONE: State = { open: false, question: null };
let state = NONE;
const listeners = new Set<() => void>();
function publish(question: State['question']): void {
  state = { open: works.length > 0, question };
  for (const tell of listeners) tell();
}

const markOf = (entry: unknown): number | null => {
  const mark = typeof entry === 'object' && entry !== null ? (entry as Record<string, unknown>)[MARK] : null;
  return typeof mark === 'number' ? mark : null;
};

function lay(): void {
  // Straight to the browser: to the Next.js router all these entries are one screen.
  const { pushState, replaceState } = History.prototype;
  const page = { ...window.history.state };
  // Going down to the page's entry later must not move the page to where it was scrolled before.
  window.history.scrollRestoration = 'manual';
  replaceState.call(window.history, { ...page, [MARK]: LAYERS }, '');
  for (let mark = LAYERS - 1; mark >= 0; mark--) pushState.call(window.history, { ...page, [MARK]: mark }, '');
  window.history.scrollRestoration = 'auto';
}

let stepping = false;
/**
 * Goes so many entries on purpose; the browser reports it with a popstate, or never when the step is refused. Where the
 * browser can, to that very entry: a quick Back of the person in between must not make it land further down.
 */
function step(by: number): Promise<void> {
  return new Promise((resolve) => {
    stepping = true;
    const end = (e?: Event) => {
      // An entry of another page: a Back of the person was faster, and the router must hear of it.
      if (!e || markOf((e as PopStateEvent).state) !== null) e?.stopImmediatePropagation();
      window.removeEventListener('popstate', end, true);
      clearTimeout(late);
      stepping = false;
      resolve();
    };
    const late = setTimeout(end, 1000);
    window.addEventListener('popstate', end, true);
    const nav = 'navigation' in window ? window.navigation : undefined;
    const to = nav?.currentEntry ? nav.entries()[nav.currentEntry.index + by] : undefined;
    if (!nav || !to) return window.history.go(by);
    const going = nav.traverseTo(to.key);
    // Refused or overtaken by another step: `late` goes on.
    going.committed?.catch(() => undefined);
    going.finished?.catch(() => undefined);
  });
}

let settling: Promise<void> | null = null;
/** Lays the layers when there is work, takes them away when there is none. One card in the place of another: nothing moves. */
function settle(): Promise<void> {
  settling ??= (async () => {
    await null;
    // A step can be overtaken by a Back of the person: then once more, but never for ever.
    for (let tries = 0; tries < 5; tries++) {
      const mark = markOf(window.history.state);
      if (works.length > 0) {
        if (mark === 0 || isLeaving()) break;
        // On one of our own layers (a Back came in between): up again. New ones only from the entry of a page.
        if (mark !== null && mark < LAYERS && tries < 4) {
          await step(mark);
          continue;
        }
        lay();
        break;
      }
      if (mark === null || mark === LAYERS || isLeaving()) break;
      await step(mark - LAYERS);
    }
    if (markOf(window.history.state) === LAYERS) window.history.scrollRestoration = 'auto';
    settling = null;
  })();
  return settling;
}

function ask(): void {
  const work = works.at(-1)?.current;
  if (!work || work.hold || state.question) return;
  if (work.over && work.leave !== 'page') return work.leave();
  publish({ text: work.text });
}

function onPop(e: PopStateEvent): void {
  if (stepping || isLeaving()) return;
  const mark = markOf(e.state);
  if (mark === null) return;
  if (works.length === 0) {
    // Entries of work that is over (a link was used, or a reload): on to the entry of the page.
    if (mark < LAYERS) void settle();
    return;
  }
  // The router was told first, and this Back has just opened the screen of this work ("Change number", then Back): it is not for it.
  if ((works.at(-1)!.current.since ?? 0) > e.timeStamp) return;
  // The same screen: the router has nothing to do.
  e.stopImmediatePropagation();
  if (mark === 0) return;
  const { over, hold, leave: close } = works.at(-1)!.current;
  // The only thing open is a card that just shows something: it closes, and `settle` goes on down from here.
  if (works.length === 1 && over && !hold && close !== 'page') return close();
  window.history.go(mark);
  ask();
}

/** What "Yes" does after the work on the page is given up, when it was not Back that asked. */
let then: (() => void) | null = null;
/** Leaves this page by a button: at once, or after "Yes" when something on it is not saved. */
export function askFirst(go: () => void): void {
  // The layers of a card that has just closed go first.
  if (works.length === 0) return settling ? void settling.then(go) : go();
  ask();
  then = state.question ? go : null;
}

const stay = (): void => {
  then = null;
  publish(null);
};
function leave(): void {
  const work = works.at(-1);
  const go = then;
  then = null;
  publish(null);
  if (!work) return;
  if (go) return void endUnfinished().then(go);
  if (work.current.leave !== 'page') return work.current.leave();
  works.pop();
  publish(null);
  window.history.go(-LAYERS - 1);
}

/**
 * While `on`, Back asks before this work is stopped. Every card in which something is done has it (through `DialogFrame`, or
 * by itself), every page with changes that are not saved, and a half-filled login or registration.
 */
export function useUnfinished(on: boolean, whatYesDoes: Work['leave'], { hold = false, over = false, text }: Partial<Omit<Work, 'leave' | 'since'>> = {}): void {
  const work = useRef<Work>({ leave: whatYesDoes, hold, over, text });
  useLayoutEffect(() => {
    work.current = { leave: whatYesDoes, hold, over, text, since: work.current.since };
  });
  useLayoutEffect(() => {
    if (!on) return;
    work.current.since = performance.now();
    works.push(work);
    publish(state.question);
    void settle();
    return () => {
      const at = works.indexOf(work);
      if (at < 0) return;
      works.splice(at, 1);
      publish(null);
      void settle();
    };
  }, [on]);
}

/** A card, menu or sheet that only shows something: while `on`, Back closes only it, without a question (lib/unfinished.spec.tsx). */
export function useBackCloses(on: boolean, close: () => void): void {
  useUnfinished(on, close, { over: true });
}

/** The work is done and another page opens by itself: first the layers go, then `await`ed code may use the router. */
export function endUnfinished(): Promise<void> {
  works.length = 0;
  publish(null);
  return settle();
}

/**
 * A link inside an open card, menu or page: first the layers go, then the link is followed. Else each such link would leave
 * them behind in the history, and the browser keeps only about 50 entries.
 */
function followLink(e: MouseEvent, open: (path: string) => void): void {
  if ((works.length === 0 && !settling) || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = e.target instanceof Element ? e.target.closest('a') : null;
  if (!link || link.target || link.hasAttribute('download')) return;
  const to = new URL(link.href, window.location.href);
  if (to.origin !== window.location.origin) return;
  // The link still hears the click; Next.js leaves a prevented one alone.
  e.preventDefault();
  if (to.pathname === window.location.pathname) {
    // To the page that is open already: nothing else would close the card. Open work on that page simply goes on.
    const all = works.map((w) => w.current);
    for (const { over, leave: close } of all) if (over && close !== 'page') close();
    if (all.some((w) => !w.over)) return;
  }
  void endUnfinished().then(() => open(to.pathname + to.search + to.hash));
}

/** "Yes" outside the panel: the form is emptied, then the page before. Where there is none, the empty form stands there. */
export function leaveForm(clear: () => void): void {
  clear();
  void endUnfinished().then(() => window.history.back());
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
/** For the one place that shows the question (`UnfinishedGuard`). `openPath` follows a link of the site; it must not change. */
export function useUnfinishedQuestion(openPath: (path: string) => void): { question: State['question']; stay: () => void; leave: () => void } {
  const { open, question } = useSyncExternalStore(
    subscribe,
    () => state,
    () => NONE,
  );
  useLayoutEffect(() => {
    window.addEventListener('popstate', onPop, true);
    void settle();
    return () => window.removeEventListener('popstate', onPop, true);
  }, []);
  useEffect(() => {
    const onClick = (e: MouseEvent) => followLink(e, openPath);
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [openPath]);
  // Android gives Back here first, also before the first touch and while the question is open.
  useEffect(() => {
    if (!open) return;
    // The Escape of a keyboard is not Back: the card on top hears it itself. Prevented, or Android would close the next card too.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && e.preventDefault();
    window.addEventListener('keydown', onKey, true);
    const off = watchAndroidBack(ask);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      off();
    };
  }, [open]);
  return { question, stay, leave };
}
