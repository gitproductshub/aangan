import * as Sentry from '@sentry/node';
import { scrub } from '../common/scrub.js';
import type { AppConfig } from '../config.js';

/**
 * Error alerts (V5-24 "Sentry alerts"): an error nobody planned for goes to Sentry, which emails the owner. Only when
 * SENTRY_DSN is set (hosting Environment Variables). Never personal data: no cookies, headers, body, IP or user email;
 * every text is scrubbed (emails, phones, codes, tokens, addresses). The person sees only the error ID (AllErrorsFilter),
 * which is also on the Sentry report, so support can find it.
 */
export function startErrorReporting(config: AppConfig): void {
  if (!config.sentryDsn) return;
  Sentry.init({
    dsn: config.sentryDsn,
    environment: config.environment,
    release: config.version,
    // Nothing personal is collected: no user info, cookies, headers, query, bodies.
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    // Errors only: no tracing / OpenTelemetry (free plan, and no slowdown on every request).
    enableOpenTelemetrySetup: false,
    defaultIntegrations: Sentry.getDefaultIntegrationsWithoutPerformance().filter(
      (integration) => integration.name !== 'RequestData' && integration.name !== 'Console',
    ),
    beforeSend: cleanEvent,
    beforeBreadcrumb: () => null,
  });
}

/** Removes everything personal from a report before it leaves the server (also used by the tests). */
export function cleanEvent<E extends Sentry.ErrorEvent>(event: E): E {
  delete event.request;
  delete event.breadcrumbs;
  delete event.server_name;
  if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
  if (event.message) event.message = scrub(event.message);
  for (const value of event.exception?.values ?? []) {
    if (value.value) value.value = scrub(value.value);
    for (const frame of value.stacktrace?.frames ?? []) {
      delete frame.vars;
      delete frame.pre_context;
      delete frame.context_line;
      delete frame.post_context;
    }
  }
  return event;
}

export interface ErrorTags {
  errorId: string;
  requestId?: string;
  userId?: string;
  role?: string;
}

/** Sends one unplanned error with its error ID and request ID (no-op without SENTRY_DSN). */
export function reportError(error: unknown, tags: ErrorTags): void {
  if (!Sentry.isEnabled()) return;
  Sentry.withScope((scope) => {
    scope.setTag('error_id', tags.errorId);
    if (tags.requestId) scope.setTag('request_id', tags.requestId);
    if (tags.role) scope.setTag('role', tags.role);
    if (tags.userId) scope.setUser({ id: tags.userId });
    Sentry.captureException(error);
  });
}
