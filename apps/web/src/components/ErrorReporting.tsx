'use client';

import { useEffect } from 'react';
import { startErrorReporting } from '../lib/error-reporting';

/** Starts website error alerts once the page has loaded and the browser is idle (no cost to the first load). */
export function ErrorReporting() {
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
    const start = () => void startErrorReporting();
    const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 2000));
    if (document.readyState === 'complete') idle(start);
    else window.addEventListener('load', () => idle(start), { once: true });
  }, []);
  return null;
}
