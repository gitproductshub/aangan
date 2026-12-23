import { useEffect, useLayoutEffect, useState } from 'react';
import { type Guard, isLeaving, layLayers, stepsUp, watchAndroidBack } from './back-guard';

const TOUCHES = ['pointerup', 'keydown', 'click'] as const;

/**
 * Back on this screen calls `onBack` and stays here. `asking` = the question is open. `onBack` must not change between
 * renders. Layout effect: the layers are there before the screen can be seen.
 */
export function useBackGuard(guard: Guard, asking: boolean, onBack: () => void): void {
  // The first screen until its first touch: Chrome does not count the layers yet, Android's Back needs the watcher.
  const [untouched, setUntouched] = useState(false);

  useLayoutEffect(() => {
    const steps = stepsUp(guard, window.history.state);
    // Quick Backs from Terms (outside the panel) can end on a layer before this screen was there.
    if (steps > 0 && !isLeaving()) {
      window.history.go(steps);
      onBack();
    } else if (layLayers(guard)) setUntouched(true);
    const onPop = (e: PopStateEvent) => {
      if (isLeaving()) return;
      const up = stepsUp(guard, e.state);
      if (up === 0) return;
      // All layers are this same screen: the router has nothing to do.
      e.stopImmediatePropagation();
      window.history.go(up);
      onBack();
    };
    window.addEventListener('popstate', onPop, true);
    return () => window.removeEventListener('popstate', onPop, true);
  }, [guard, onBack]);

  useEffect(() => {
    if (!untouched) return;
    // Escape is no touch for Chrome (it means "close", like Android's Back).
    const touched = (e: Event) => (e as KeyboardEvent).key !== 'Escape' && setUntouched(false);
    for (const t of TOUCHES) window.addEventListener(t, touched, true);
    return () => {
      for (const t of TOUCHES) window.removeEventListener(t, touched, true);
    };
  }, [untouched]);

  const watch = untouched || asking;
  useEffect(() => (watch ? watchAndroidBack(onBack) : undefined), [watch, onBack]);
}
