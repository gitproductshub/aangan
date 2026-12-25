import type { AccountRole } from '../generated/prisma/client.js';
import type { ListKind } from '@aangan/validation';
import type { InviteRow } from '../admin/demo.service.js';
import type { MemberListView } from '../admin/members.service.js';
import type { AuthMember } from '../auth/auth.service.js';
import type { AdminListingLine } from '../listings/admin-listings.service.js';
import type { ListPage, ListQuery } from '../common/list-page.js';

/** What the global search looks through. */
export type SearchKind = 'members' | 'listings' | 'team' | 'invites' | 'lists';

/** Super Admins and staff. */
export interface TeamHit {
  id: string;
  fullName: string;
  role: AccountRole;
  email: string;
  open: boolean;
}
export interface ListHit {
  id: string;
  kind: ListKind;
  en: string;
  hi: string | null;
  gu: string | null;
  shown: boolean;
  /** Areas: their city. */
  city: { id: string; en: string; hi: string | null; gu: string | null } | null;
}
export interface SearchHits {
  members: MemberListView;
  listings: AdminListingLine;
  team: TeamHit;
  invites: InviteRow;
  lists: ListHit;
}

/**
 * The one search of Aangan (P1 Dashboard; CLAUDE.md section 21, SCALE-PLAN 4): screens ask only this. Now PostgreSQL
 * answers (`PostgresSearch`); a search engine later is one more class here, and no screen changes.
 */
export abstract class SearchService {
  /** How many of every kind, in one go. */
  abstract counts(by: AuthMember, q: string): Promise<Record<SearchKind, number>>;
  abstract find<K extends SearchKind>(by: AuthMember, kind: K, q: string, page: ListQuery): Promise<ListPage<SearchHits[K]>>;
}
