'use client';

import { useEffect } from 'react';

const KEY = 'aangan-look';

/** Leaves the name and colours of the branding on the phone, for the page it shows without internet (`offlineLook`). */
export function KeptLook({ look }: { look: string | null }) {
  useEffect(() => {
    try {
      if (look) localStorage.setItem(KEY, look);
      else localStorage.removeItem(KEY);
    } catch {
      // No storage in this browser: that page looks like ours.
    }
  }, [look]);
  return null;
}
