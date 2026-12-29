import type { HelpTopic, TicketCategory } from '@aangan/validation';
import type { State } from '../_admin/InfoCard';
import { MEMBER_ROLES, type MemberRole } from '../_admin/member-types';
import type { Locale } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';

export type Three = Record<Locale, string>;
/** GET /help-content/... (apps/api/src/support-content/help-content.service.ts). */
export interface Article {
  id: string;
  topic: HelpTopic;
  roles: MemberRole[];
  question: Three;
  answer: Three;
  video: string | null;
  shown: boolean;
}
export interface Reply {
  id: string;
  category: TicketCategory | null;
  name: Three;
  words: Three;
  shown: boolean;
}
export interface ProblemNotice {
  id: string;
  roles: MemberRole[];
  words: Three;
  createdAt: string;
  endsAt: string;
  running: boolean;
  by: string | null;
}
export const NOTHING: Three = { en: '', hi: '', gu: '' };
/** "Everybody", or the names of the roles. */
export const rolesText = (m: Messages, roles: MemberRole[]): string => (roles.length === MEMBER_ROLES.length ? m.helpContent.everybody : MEMBER_ROLES.filter((r) => roles.includes(r)).map((r) => m.panel.role[r]).join(', '));
export const shownState = (m: Messages, shown: boolean): State => (shown ? { tone: 'ok', text: m.helpContent.shown } : { tone: 'off', text: m.helpContent.hidden });
