'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Around } from './MapView';

/** Good enough for one house: no need to wait any longer. */
const GOOD_M = 15;
/** A phone gets better for some seconds after its first answer. */
const BETTER_MS = 8_000;
const FIRST_MS = 15_000;

/**
 * "Where I am now" (owner, 25/12/2026): the first answer of a phone is often some hundred metres wrong, so for a few seconds the best
 * one is taken, and it is said within how many metres it is right. `onPlace` hears every better one at once.
 */
export function useWhereIAm(onPlace: (at: Around) => void): { asking: boolean; around: Around | null; problem: 'denied' | 'none' | null; ask: () => void; stop: () => void } {
  const [asking, setAsking] = useState(false);
  const [around, setAround] = useState<Around | null>(null);
  const [problem, setProblem] = useState<'denied' | 'none' | null>(null);
  const end = useRef<(() => void) | null>(null);
  const stop = useCallback(() => {
    end.current?.();
    end.current = null;
    setAsking(false);
  }, []);
  useEffect(() => () => end.current?.(), []);
  const ask = () => {
    stop();
    setProblem(null);
    setAround(null);
    if (!navigator.geolocation) return setProblem('none');
    setAsking(true);
    let best: Around | null = null;
    const over = (why: 'denied' | 'none') => {
      stop();
      if (!best) setProblem(why);
    };
    let clock = window.setTimeout(() => over('none'), FIRST_MS);
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const at = { lat: coords.latitude, lng: coords.longitude, metres: Math.max(1, Math.round(coords.accuracy)) };
        if (!best) {
          window.clearTimeout(clock);
          clock = window.setTimeout(stop, BETTER_MS);
        }
        if (!best || at.metres < best.metres) {
          best = at;
          setAround(at);
          onPlace(at);
        }
        if (best.metres <= GOOD_M) stop();
      },
      ({ code }) => over(code === 1 ? 'denied' : 'none'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: FIRST_MS },
    );
    end.current = () => {
      window.clearTimeout(clock);
      navigator.geolocation.clearWatch(watch);
    };
  };
  return { asking, around, problem, ask, stop };
}
