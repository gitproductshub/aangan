import type { Logger } from '@nestjs/common';

type AlertKind = 'LOGIN' | 'TRAFFIC' | 'DATA' | 'COMPANY';
/** What needs a look, and about whom: an internet connection, an account or a company we use. */
export interface Alert {
  kind: AlertKind;
  ip?: string;
  userId?: string;
  company?: string;
  number?: number;
}

type Listener = (alert: Alert) => void;
const listeners = new Set<Listener>();
/** Called by the watch module; gives back how to stop. */
export function onAlert(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** V5-24 "Super Admin ko turant alert": one line in the server log, and the alert itself (list, bell and phone; Phase 10.4). Never waits, never throws. */
export function alertSuperAdmin(logger: Logger, words: string, alert: Alert): void {
  logger.error(`SUPER ADMIN ALERT: ${words}`);
  for (const listener of listeners) listener(alert);
}
