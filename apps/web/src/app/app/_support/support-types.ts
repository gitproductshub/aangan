import { type HelpTopic, supportDue, supportOpen, type TicketCategory, type TicketState } from '@aangan/validation';
import type { BadgeTone } from '../../../components/Chip';
import type { Messages } from '../../../i18n/en';
import { fill } from '../../../i18n/config';
import { dateText } from '../../../lib/date';

export interface HelpArticle {
  id: string;
  topic: HelpTopic;
  question: string;
  answer: string;
  video: string | null;
}
export interface TicketLine {
  id: string;
  number: number;
  category: TicketCategory;
  status: TicketState;
  unread: boolean;
  words: string;
  stars: number | null;
  at: string;
  lastAt: string;
}
export interface TicketPicture {
  id: string;
  kind: 'PHOTO' | 'PDF';
  url: string;
  small: string | null;
}
export interface TicketWord {
  id: string;
  mine: boolean;
  /** Only the team reads it, and who of the team wrote it: only in the inbox of support. */
  internal?: boolean;
  by?: string | null;
  words: string | null;
  event: string | null;
  detail: string | null;
  files: TicketPicture[];
  at: string;
}
export interface Ticket extends Omit<TicketLine, 'words' | 'lastAt'> {
  list: TicketWord[];
  pictures: boolean;
  answerBy: string | null;
}
type Words = Messages['support'];

/** What happened in his ticket. */
export const eventOf = (t: Words, { event, detail }: TicketWord): string => fill((t.events as Record<string, string>)[event ?? ''] ?? '', { s: detail ?? '' });
export const TICKET_TONE: Record<TicketState, BadgeTone> = { NEW: 'info', OPEN: 'info', WAITING: 'warn', SOLVED: 'ok', CLOSED: 'off' };
export const ticketWrong = (t: Words, code: string | undefined): string => (code && code !== 'FAIL' && code in t.wrong ? t.wrong[code as keyof Words['wrong']] : t.wrong.FAIL);
/** "Support is open now, till 7:00 PM", or when it opens. */
export const hoursText = (t: Words, now = new Date()): string => (supportOpen(now) ? t.open : fill(t.closed, { d: dateText(supportDue(now, 0).toISOString()) }));

/** What he wants to tell is mostly about the page he is on; he can choose another one. */
export function categoryOf(path: string): TicketCategory | null {
  if (/^\/app\/(listings|find|saved|projects|with-broker|add-for|given|network)(\/|$)/.test(path)) return 'LISTING';
  if (/^\/app\/plan(\/|$)/.test(path)) return 'PAYMENT';
  if (/^\/app\/account(\/|$)/.test(path)) return 'LOGIN';
  return null;
}
/** The questions that belong to this page stand first. */
export function topicOf(path: string): HelpTopic | null {
  if (/^\/app\/(find|saved|requirements|enquiries)(\/|$)/.test(path)) return 'FIND';
  if (/^\/app\/(listings|with-broker|add-for|given|papers)(\/|$)/.test(path)) return 'SELL';
  if (/^\/app\/(customers|deals|network|friends|brokers)(\/|$)/.test(path)) return 'PEOPLE';
  if (/^\/app\/(projects|visits|company|team)(\/|$)/.test(path)) return 'PROJECT';
  if (/^\/app\/(diary|land|locker|partners|reports)(\/|$)/.test(path)) return 'PRIVATE';
  if (/^\/app\/(shop|services|old-work|ratings)(\/|$)/.test(path)) return 'SHOP';
  if (/^\/app\/(account|settings)(\/|$)/.test(path)) return 'ACCOUNT';
  if (/^\/app\/(plan|loan|agreements)(\/|$)/.test(path)) return 'MONEY';
  return null;
}
