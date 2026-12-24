import type { AuditRow } from './control-types';
import type { MemberListRow, MemberRole } from './member-types';

/** Answers of apps/api/src/admin/dashboard.controller.ts. */
export const TODO_KINDS = ['account', 'rera', 'phone', 'demo'] as const;
export type TodoKind = (typeof TODO_KINDS)[number];
export type TodoCounts = Record<TodoKind, number>;

export interface TodoRow {
  id: string;
  kind: TodoKind;
  memberId: string;
  fullName: string;
  email: string;
  role: MemberRole;
  city: string | null;
  /** Waiting since; for a demo: when it ends. */
  at: string;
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
  todo: { counts: TodoCounts; first: TodoRow[] };
  newest: MemberListRow[];
  changes: AuditRow[];
}

/** The page where this kind of work is done, and the same page with one item open. */
const PAGE: Record<TodoKind, string> = { account: '/app/approvals', rera: '/app/settings/rera', phone: '/app/settings/phones', demo: '/app/settings/demo?show=ending' };
export const todoPage = (kind: TodoKind | null) => (kind ? PAGE[kind] : '/app/todo');
export const todoItem = (row: TodoRow) => `${PAGE[row.kind]}${PAGE[row.kind].includes('?') ? '&' : '?'}open=${row.id}`;
export const todoTotal = (counts: TodoCounts) => TODO_KINDS.reduce((n, k) => n + counts[k], 0);
/** Waits a day or longer: orange. */
export const isLate = (row: TodoRow) => row.kind !== 'demo' && Date.now() - new Date(row.at).getTime() >= 86_400_000;
export const percent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);
