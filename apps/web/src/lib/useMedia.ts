'use client';

import { useCallback, useSyncExternalStore } from 'react';

/** Does the screen match this media query now? For screens whose web and phone layouts are really different (table / cards). */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (tell: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', tell);
      return () => media.removeEventListener('change', tell);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
