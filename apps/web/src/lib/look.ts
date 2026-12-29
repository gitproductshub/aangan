import { api } from './api';
import { endUnfinished } from './unfinished';

/**
 * Staff look at the screens of a member (P7 "View as user"; Phase 9.6). The server answers only pages that are not private and changes nothing;
 * this says which pages those are, so that the others show it at once instead of an error.
 */
const ID = '[0-9a-f-]{36}';
const OPEN = new RegExp(`^/app/(settings|plan|saved|find(/${ID})?|listings(/${ID})?|projects(/${ID})?|company|shop|services|old-work|ratings|profile|requirements|loan|home-setup|help|my-tickets(/${ID})?)$`);
export const mayLook = (path: string) => OPEN.test(path);

let member: string | null = null;
/** AppGate says it: whose screens these are; null = the person's own. */
export const setLookingAt = (id: string | null) => {
  member = id;
};
export const lookingAt = () => member;

const OVER = 'aangan.look-over';
/** Back to the page of the member, as himself. `over`: the 15 minutes ended, so that page says why. */
export async function endLook(over = false): Promise<void> {
  const id = member;
  if (over) window.sessionStorage.setItem(OVER, '1');
  // Over already: nothing left to end.
  await api('/auth/look/end', { method: 'POST' });
  await endUnfinished();
  member = null;
  leaveLook(id);
}
export function leaveLook(id: string | null): void {
  window.location.replace(id ? `/app/members/${id}` : '/app');
}
/** Once: did a look just end by itself? */
export function lookWasOver(): boolean {
  const over = window.sessionStorage.getItem(OVER) !== null;
  window.sessionStorage.removeItem(OVER);
  return over;
}
