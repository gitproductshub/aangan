import type { AuditRow } from './control-types';
import type { Names } from '../_property/property-types';
import type { MemberListRow, MemberRole } from './member-types';

/** Answers of apps/api/src/admin/dashboard.controller.ts. */
export const TODO_KINDS = ['account', 'listing', 'project', 'ticket', 'complaint', 'rera', 'shop', 'review', 'locker', 'payment', 'ad', 'phone', 'demo'] as const;
export type TodoKind = (typeof TODO_KINDS)[number];
export type TodoCounts = Record<TodoKind, number>;

export interface TodoRow {
  id: string;
  kind: TodoKind;
  /** Null and '': a ticket of somebody without an account who gave no name. */
  memberId: string | null;
  fullName: string;
  email: string | null;
  role: MemberRole | null;
  city: string | null;
  /** Waiting since; for a demo: when it ends. */
  at: string;
}
/** The to-do card, of all work or of one day. */
export interface TodoSummary {
  counts: TodoCounts;
  late: TodoCounts;
  oldest: Record<TodoKind, string | null>;
  first: TodoRow[];
}
export interface DashboardData {
  total: number;
  newThisWeek: number;
  active: number;
  held: number;
  demo: { running: number; ending: number; ended: number };
  roles: Record<MemberRole, number>;
  cities: { city: string; members: number }[];
  otherCities: number;
  /** The last 30 days, today last; `day` = "2026-12-24" in India time. */
  joined: { day: string; members: number }[];
  /** Who asked about a property, a project or a shop, per day of the last 30 (Phase 10.14). */
  leads: { day: string; leads: number }[];
  /** What stands on the website now or soon; `first`: banners in their order, then events by their day. */
  site: { banners: number; events: number; featured: number; first: { id: string; kind: 'banner' | 'event'; title: Names; startsAt: string | null; endsAt: string | null }[] };
  /** `late`: waiting a day or longer; `oldest`: the longest waiting one of a kind, of the demos the first to end. */
  todo: TodoSummary;
  newest: MemberListRow[];
  changes: AuditRow[];
}

/** The page where this kind of work is done, and the same page with one item open. */
const PAGE: Record<TodoKind, string> = { account: '/app/approvals', listing: '/app/listings?show=WAITING', project: '/app/projects?show=WAITING', ticket: '/app/todo?kind=ticket', complaint: '/app/todo?kind=complaint', rera: '/app/settings/rera', shop: '/app/settings/shops', review: '/app/reviews', locker: '/app/settings/locker', payment: '/app/settings/payment?show=check', ad: '/app/featured?show=ads', phone: '/app/settings/phones', demo: '/app/settings/demo?show=ending' };
const plus = (path: string, query: string) => `${path}${path.includes('?') ? '&' : '?'}${query}`;
/** With a `day` the pages of the work cannot help (they show all): the to-do list of that day. */
export const todoPage = (kind: TodoKind | null, late = false, day: string | null = null) => (day ? `/app/todo?day=${day}${kind ? `&kind=${kind}` : ''}` : kind ? late ? plus(PAGE[kind], 'late=1') : PAGE[kind] : '/app/todo');
export const todoItem = (row: TodoRow) => ['listing', 'project', 'ticket', 'complaint'].includes(row.kind) ? `/app/${row.kind}s/${row.id}` : plus(PAGE[row.kind], `open=${row.id}`);
export const todoTotal = (counts: TodoCounts) => TODO_KINDS.reduce((n, k) => n + counts[k], 0);
/** Waits a day or longer: orange. */
export const isLate = (row: TodoRow) => row.kind !== 'demo' && Date.now() - new Date(row.at).getTime() >= 86_400_000;
/** Midnights from now to this moment: 0 = today, 1 = tomorrow. */
export function daysUntil(iso: string): number {
  const midnight = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
  return Math.round((midnight(new Date(iso)) - midnight(new Date())) / 86_400_000);
}
export const percent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
