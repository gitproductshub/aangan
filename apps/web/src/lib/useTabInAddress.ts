'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

/**
 * The chosen tab of a page whose lines open other pages: it stands in the address, so the arrow beside the title and Back come to the same tab
 * again. `words` = what the address says for each tab; no word = the first tab.
 */
export function useTabInAddress<T extends string>(name: string, first: T, words: Partial<Record<T, string>>): [T, (tab: T) => void] {
  const word = useSearchParams().get(name);
  const [tab, setTab] = useState<T>(() => (Object.keys(words) as T[]).find((one) => words[one] === word) ?? first);
  return [
    tab,
    (next) => {
      const url = new URL(window.location.href);
      if (words[next]) url.searchParams.set(name, words[next]);
      else url.searchParams.delete(name);
      // With the state it has: the marks of the Back button stay, and nothing is loaded again.
      window.history.replaceState(window.history.state, '', url);
      setTab(next);
    },
  ];
}
