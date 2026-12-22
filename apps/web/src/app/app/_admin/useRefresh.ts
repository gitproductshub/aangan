'use client';

import { useEffect } from 'react';
import { REFRESH_EVENT } from '../../../lib/live';

/** Loads now and whenever something changed: live "approvals" event, back to the app, or the 30-second check (AppGate). */
export function useRefresh(load: () => Promise<void>): void {
  useEffect(() => {
    const run = () => void load();
    run();
    window.addEventListener(REFRESH_EVENT, run);
    return () => window.removeEventListener(REFRESH_EVENT, run);
  }, [load]);
}
