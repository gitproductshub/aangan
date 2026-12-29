import type { TicketCategory, TicketPriority, TicketState } from '@aangan/validation';
import type { Messages } from '../../../i18n/en';
import { fill } from '../../../i18n/config';
import { dateText, timeText } from '../../../lib/date';
import type { AccountRole } from '../../../lib/panel-nav';
import type { TicketWord } from '../_support/support-types';

/** FREE = nobody has it yet, MINE, ALL = every open one, SENT = sent on to Super Admin or the developer, DONE = solved and closed. */
export type TicketView = 'FREE' | 'MINE' | 'ALL' | 'SENT' | 'DONE';
export type SentTo = 'ADMIN' | 'DEVELOPER';
export type After = 'WAITING' | 'OPEN' | 'SOLVED';
type Source = 'APP' | 'ERROR' | 'WEBSITE' | 'CALL' | 'WHATSAPP' | 'EMAIL' | 'AANGAN';
export interface TicketMember {
  id: string;
  name: string;
  role: AccountRole;
  city: string | null;
}
interface TicketHead {
  id: string;
  number: number;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketState;
  source: Source;
  /** Null: from somebody without an account. */
  member: TicketMember | null;
  contact: string | null;
  at: string;
  askedAt: string;
  /** The first answer by then; null = answered. */
  dueAt: string | null;
  /** Somebody else has to look at it. */
  sentTo: SentTo | null;
}
interface OtherTicket {
  id: string;
  number: number;
  category: TicketCategory;
  status: TicketState;
  at: string;
}
export interface TeamLine extends TicketHead {
  words: string;
  assigned: string | null;
}
interface TeamWord extends TicketWord {
  internal: boolean;
  by: string | null;
}
export interface TeamTicket extends TicketHead {
  assigned: { id: string; name: string } | null;
  phone: string | null;
  email: string | null;
  gone: boolean;
  screen: string | null;
  listing: { id: string; live: boolean } | null;
  errorCode: string | null;
  device: string | null;
  appVersion: string | null;
  stars: number | null;
  closesAt: string | null;
  /** Other tickets of the same person: how many, and the newest. */
  others: number;
  otherList: OtherTicket[];
  list: TeamWord[];
  /** What staff asked to read (V4-6); `agreementId` only for Super Admin. */
  agreements: { id: string; number: string; allowed: boolean | null; agreementId: string | null }[];
  /** Super Admin looks at one of a test account. */
  test: boolean;
  lead: boolean;
}
export interface TicketNumbers {
  free: number;
  mine: number;
  all: number;
  sent: number;
  urgent: number;
  late: number;
  seesAll: boolean;
}
export interface TicketPerson {
  id: string;
  name: string;
  role: string | null;
  waiting: number;
}

type Words = Messages['tickets'];
export const ticketError = (t: Words, code: string | undefined): string => (code && code in t.wrong ? t.wrong[code as keyof Words['wrong']] : t.wrong.FAIL);
export const nameOf = (m: Messages, ticket: Pick<TicketHead, 'member' | 'contact'>): string => ticket.member?.name ?? (ticket.contact || m.tickets.noAccount);
export const isLate = ({ dueAt }: Pick<TicketHead, 'dueAt'>, now = new Date()): boolean => dueAt !== null && new Date(dueAt) < now;
export const whenOf = (at: string): string => `${dateText(at)}, ${timeText(at)}`;

/** What happened in a ticket, in the words of the team. */
export function eventText(m: Messages, { event, detail }: Pick<TicketWord, 'event' | 'detail'>): string {
  const t = m.tickets;
  const known: Record<string, string> = t.events;
  const names: Record<string, Record<string, string>> = { CATEGORY: m.support.kinds, PRIORITY: t.priorities, STATUS: t.states, SENT_ON: t.sentTo };
  return fill(known[event ?? ''] ?? '', { s: names[event ?? '']?.[detail ?? ''] ?? detail ?? '' });
}

/** For the developer: what he needs to find the fault, and nothing about the person. */
export function forDeveloper(ticket: TeamTicket): string {
  const why = ticket.list.filter((m) => m.event === 'SENT_ON').at(-1)?.words;
  const facts = [['Page', ticket.screen], ['Device', ticket.device], ['App version', ticket.appVersion], ['Error number', ticket.errorCode], ['Property', ticket.listing?.id]].filter(([, value]) => value);
  return [`Ticket ${ticket.number}, ${whenOf(ticket.at)}`, ...facts.map(([name, value]) => `${name}: ${value}`), ...(why ? ['', why] : [])].join('\n');
}
