import type { TeamLine } from '../_tickets/ticket-types';

/** Answer of GET /staff/today (apps/api/src/staff/staff-home.service.ts). */
export type StaffWork = 'ticket' | 'complaint' | 'listing' | 'check' | 'rera' | 'shop' | 'phone' | 'payment' | 'call' | 'demo';
export interface WaitingWork {
  kind: StaffWork;
  n: number;
  late: number;
  /** Waiting since; of the free days: when the first ones end; null where nothing has a time. */
  oldest: string | null;
}
export interface TeamPerson {
  id: string;
  name: string;
  /** Key of a role of the PDF, else the name Super Admin gave; null = Super Admin. */
  role: string | null;
  open: number;
  late: number;
  solved: number;
}
export interface StaffToday {
  /** Null: no right of this person has work that comes in. */
  todo: WaitingWork[] | null;
  mine: { n: number; first: TeamLine[] } | null;
  /** Only for who gives out the tickets. */
  team: { free: number; people: TeamPerson[] } | null;
}
