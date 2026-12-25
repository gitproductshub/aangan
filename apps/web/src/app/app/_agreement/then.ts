/** Links that come by WhatsApp: "Add a property for me" (Phase 3.9) and one property (Phase 3.10). */
const LINKS = /^\/app\/(add-for\/[A-Za-z0-9]+|find\/[0-9a-f-]{36})$/;
const THEN = 'aangan:then';

/** Logged out: the link opens again after the login (CustomerHome). Only these links, only in this tab. */
export function rememberThen(): void {
  if (LINKS.test(window.location.pathname)) window.sessionStorage.setItem(THEN, window.location.pathname);
}
export function takeThen(): string | null {
  const path = window.sessionStorage.getItem(THEN);
  window.sessionStorage.removeItem(THEN);
  return path && LINKS.test(path) ? path : null;
}
