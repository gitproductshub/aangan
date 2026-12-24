import type { CustomerKind } from '@aangan/validation';
import type { MemberRole, StateFilter } from './member-types';
import { FIRST, type Place } from './useList';

export interface MembersView {
  role: MemberRole | null;
  status: StateFilter | null;
  /** Only from a line of the dashboard. */
  city: string | null;
  /** Only with the role Customer. */
  kind: CustomerKind | null;
  text: string;
  q: string;
  place: Place;
}
export const NO_FILTER: MembersView = { role: null, status: null, city: null, kind: null, text: '', q: '', place: FIRST };
/** Filters that stand in the address (a card or line of the dashboard); `from` = that address, '' = no filter in it. */
export interface MembersStart {
  from: string;
  view: Pick<MembersView, 'role' | 'status' | 'city'>;
}

/** Filters and page stay while the admin opens a member and comes back (this tab, this login only). */
let kept: { adminId: string; from: string; view: MembersView } | null = null;

export function keptMembers(adminId: string, start: MembersStart): MembersView {
  if (kept?.adminId === adminId && (start.from === '' || kept.from === start.from)) return kept.view;
  return { ...NO_FILTER, ...start.view };
}
export const keepMembers = (adminId: string, from: string, view: MembersView) => {
  kept = { adminId, from, view };
};
/** On Home: the next card opens Members with its own filter, also when it was opened (and changed) before. */
export const newMembersVisit = () => {
  if (kept) kept = { ...kept, from: '' };
};
