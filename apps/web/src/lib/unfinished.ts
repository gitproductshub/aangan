import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { isLeaving, watchAndroidBack } from './back-guard';

/**
 * Owner rule 24/12/2026, every role: Back in the middle of work (an open card where something is done, or a page with changes
 * that are not saved) never takes the screen away. It asks "Cancel this work?" first; only Yes stops it.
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
/** Goes so many entries on purpose; the browser reports it with a popstate, or never when the step is refused. */
function step(by: number): Promise<void> {
  return new Promise((resolve) => {
    stepping = true;
    const end = (e?: Event) => {
      e?.stopImmediatePropagation();
      window.removeEventListener('popstate', end, true);
      clearTimeout(late);
      stepping = false;
      resolve();
    };
    const late = setTimeout(end, 1000);
    window.addEventListener('popstate', end, true);
    window.history.go(by);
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
        if (mark !== 0 && !isLeaving()) lay();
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
  // The same screen: the router has nothing to do.
  e.stopImmediatePropagation();
  if (mark === 0) return;
  window.history.go(mark);
  ask();
}

const stay = (): void => publish(null);
function leave(): void {
  const work = works.at(-1);
  publish(null);
  if (!work) return;
  if (work.current.leave !== 'page') return work.current.leave();
  works.pop();
  publish(null);
  window.history.go(-LAYERS - 1);
}

/**
 * While `on`, Back asks before this work is stopped. Every card in which something is done has it (through `DialogFrame`, or
 * by itself), and every page with changes that are not saved. A card that only shows something does not (lib/unfinished.spec.tsx).
 */
export function useUnfinished(on: boolean, whatYesDoes: Work['leave'], { hold = false, over = false, text }: Partial<Omit<Work, 'leave'>> = {}): void {
  const work = useRef<Work>({ leave: whatYesDoes, hold, over, text });
  useLayoutEffect(() => {
    work.current = { leave: whatYesDoes, hold, over, text };
  });
  useLayoutEffect(() => {
    if (!on) return;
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

/** The work is done and another page opens by itself: first the layers go, then `await`ed code may use the router. */
export function endUnfinished(): Promise<void> {
  works.length = 0;
  publish(null);
  return settle();
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => void listeners.delete(tell);
};
/** For the one place that shows the question (`UnfinishedGuard`). */
export function useUnfinishedQuestion(): { question: State['question']; stay: () => void; leave: () => void } {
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
  // Android gives Back here first, also before the first touch and while the question is open.
  useEffect(() => (open ? watchAndroidBack(ask) : undefined), [open]);
  return { question, stay, leave };
}
