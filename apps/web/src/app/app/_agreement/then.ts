/** Where to go on after the login: only this one kind of link, only in this tab. */
export const THEN = 'aangan:then';
export function takeThen(): string | null {
  const path = window.sessionStorage.getItem(THEN);
  window.sessionStorage.removeItem(THEN);
  return path && /^\/app\/add-for\/[A-Za-z0-9]+$/.test(path) ? path : null;
}
