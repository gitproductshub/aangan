'use client';

import { useEffect } from 'react';
import { SystemScreen } from '../components/SystemScreen';
import { reportError } from '../lib/error-reporting';
import { useErrorId } from '../lib/tell-support';

/** Any crash inside a page: a plain message + an error ID, never the technical text (owner rule 17 Dec, point 2). */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // The same error ID goes to the alert (Sentry), so support can find what the person saw.
  const id = useErrorId(error.digest);
  useEffect(() => reportError(error, id), [error, id]);
  return <SystemScreen kind="error" errorId={id} onRetry={reset} />;
}
