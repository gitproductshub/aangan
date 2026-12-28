/**
 * Website error alerts (V5-24 "Sentry alerts"), only when NEXT_PUBLIC_SENTRY_DSN is set (when the image is built: images.yml).
 * The Sentry code is loaded only after the page is ready (first load stays fast) and only then; errors that happen
 * before are kept (max 10) and sent then. Nothing personal: no IP, cookies, form values, addresses with their query,
 * no screen recording; texts are cleaned of emails, phone numbers and codes.
 */
type Sentry = typeof import('@sentry/browser');

const DSN = process.env.NEXT_PUBLIC_SENTRY_DSN;
const waiting: { error: unknown; errorId?: string }[] = [];
let sentry: Sentry | null = null;
let started = false;

export function scrubText(text: string): string {
  return text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>')
    .replace(/(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, '<phone>')
    .replace(/\b(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{24,}\b/g, '<token>')
    .replace(/\b\d{6}\b/g, '<code>');
}

/** Address without query / hash (a lock link or a code never leaves the browser). */
const cleanUrl = (url: string | undefined) => (url ? url.split(/[?#]/)[0] : url);

export function reportError(error: unknown, errorId?: string): void {
  if (!DSN) return;
  if (!sentry) {
    if (waiting.length < 10) waiting.push({ error, errorId });
    return;
  }
  sentry.withScope((scope) => {
    if (errorId) scope.setTag('error_id', errorId);
    sentry?.captureException(error);
  });
}

/** Called once by <ErrorReporting /> after the page has loaded. */
export async function startErrorReporting(): Promise<void> {
  if (!DSN || started) return;
  started = true;
  const early = (event: ErrorEvent | PromiseRejectionEvent) =>
    reportError('reason' in event ? event.reason : event.error ?? event.message);
  window.addEventListener('error', early);
  window.addEventListener('unhandledrejection', early);
  const loaded = await import('@sentry/browser');
  loaded.init({
    dsn: DSN,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || 'staging',
    release: process.env.NEXT_PUBLIC_APP_VERSION,
    // Errors only: no tracing, no screen recording, no breadcrumbs of what the person clicked or typed.
    defaultIntegrations: false,
    integrations: [loaded.globalHandlersIntegration(), loaded.linkedErrorsIntegration(), loaded.dedupeIntegration()],
    beforeBreadcrumb: () => null,
    beforeSend(event) {
      delete event.user;
      if (event.request) event.request = { url: cleanUrl(event.request.url) };
      if (event.message) event.message = scrubText(event.message);
      for (const value of event.exception?.values ?? []) if (value.value) value.value = scrubText(value.value);
      return event;
    },
  });
  window.removeEventListener('error', early);
  window.removeEventListener('unhandledrejection', early);
  sentry = loaded;
  for (const item of waiting.splice(0)) reportError(item.error, item.errorId);
}
