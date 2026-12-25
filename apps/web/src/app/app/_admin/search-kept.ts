export const SEARCH_KINDS = ['members', 'listings', 'team', 'invites', 'lists'] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export interface SearchView {
  text: string;
  q: string;
  /** null = the first kind that found something. */
  kind: SearchKind | null;
}
const EMPTY_SEARCH: SearchView = { text: '', q: '', kind: null };

/** The search stays while the admin opens a result and comes back (this tab, this login only); Home starts a new one. */
let kept: { adminId: string; view: SearchView } | null = null;
export const keptSearch = (adminId: string): SearchView => (kept?.adminId === adminId ? kept.view : EMPTY_SEARCH);
export const keepSearch = (adminId: string, view: SearchView) => {
  kept = { adminId, view };
};
export const startNewSearch = () => {
  kept = null;
};
