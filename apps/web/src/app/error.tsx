'use client';

import { SystemScreen } from '../components/SystemScreen';

/** Any crash inside a page: a plain message + an error ID, never the technical text (owner rule 17 Dec, point 2). */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <SystemScreen kind="error" errorId={error.digest} onRetry={reset} />;
}
