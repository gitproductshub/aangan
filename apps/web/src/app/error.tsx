'use client';

import { useEffect } from 'react';
import { SystemScreen } from '../components/SystemScreen';
import { reportError } from '../lib/error-reporting';

/** Any crash inside a page: a plain message + an error ID, never the technical text (owner rule 17 Dec, point 2). */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // The same error ID goes to the alert (Sentry), so support can find what the person saw.
  useEffect(() => reportError(error, error.digest), [error]);
  return <SystemScreen kind="error" errorId={error.digest} onRetry={reset} />;
}
