import { fill } from '../../../i18n/config';
import type { Messages } from '../../../i18n/messages';
import type { AccountRole } from '../../../lib/panel-nav';

export const LIMIT_NAMES = ['login', 'otpSend', 'otpVerify', 'search', 'perAccount', 'perIp', 'tries', 'megabytes'] as const;
export type LimitName = (typeof LIMIT_NAMES)[number];
type Limits = Record<LimitName, number>;
export interface WatchView {
  waiting: number;
  limits: { now: Limits; defaults: Limits; least: Limits; most: number };
  perDay: { listings: number; enquiries: number };
  own: string | null;
}
interface Person {
  id: string;
  fullName: string;
  role: AccountRole;
}
export interface AlertRow {
  id: string;
  kind: 'LOGIN' | 'TRAFFIC' | 'DATA' | 'COMPANY';
  ip: string | null;
  blocked: boolean;
  member: Person | null;
  company: string | null;
  number: number | null;
  at: string;
  lastAt: string;
  seen: boolean;
}
export interface BlockedRow {
  id: string;
  net: string;
  reason: string;
  until: string | null;
  at: string;
  by: string | null;
  state: 'ON' | 'OVER' | 'OPENED';
}
export interface UseRow {
  member?: Person | null;
  route?: string;
  count: number;
  refused: number;
  bytes: number;
  ms: number;
  lastAt: string;
}
export interface UseOne {
  days: { day: string; count: number }[];
  rows: UseRow[];
}

/** Whom an alert is about, in one line. */
export function aboutText(m: Messages, a: AlertRow): string {
  if (a.member) return a.member.fullName;
  if (a.company) return (m.watch.companies as Record<string, string>)[a.company] ?? a.company;
  return a.ip ?? '—';
}
/** "60 tries in 15 minutes", or nothing. */
export const numberText = (m: Messages, a: AlertRow): string | null => (a.number !== null && (a.kind === 'LOGIN' || a.kind === 'DATA') ? fill(m.watch.number[a.kind], { n: a.number }) : null);

export const countText = (n: number, locale: string): string => new Intl.NumberFormat(locale === 'en' ? 'en-IN' : `${locale}-IN-u-nu-latn`).format(n);
/** "340 KB", "12.4 MB". */
export function sizeText(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.ceil(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(bytes < 100_000_000 ? 1 : 0)} MB`;
}

type Area = keyof Messages['watch']['areas'];
/** The first word of an address of our API -> what it is for. */
const AREAS: Record<string, Area | 'BROKER' | 'BUILDER' | 'DEVELOPER' | 'VENDOR' | 'CUSTOMER'> = {
  auth: 'login',
  otp: 'login',
  captcha: 'login',
  account: 'account',
  site: 'website',
  properties: 'search',
  'my-listings': 'listings',
  'help-listings': 'listings',
  enquiries: 'enquiries',
  agreements: 'agreements',
  broker: 'BROKER',
  builder: 'BUILDER',
  developer: 'DEVELOPER',
  partners: 'DEVELOPER',
  locker: 'DEVELOPER',
  vendor: 'VENDOR',
  customer: 'CUSTOMER',
  admin: 'admin',
  staff: 'admin',
  care: 'admin',
  'follow-up': 'admin',
  'support-reports': 'admin',
  'help-content': 'support',
  'help-articles': 'support',
  support: 'support',
  tickets: 'support',
  'my-tickets': 'support',
  complaints: 'support',
  news: 'news',
  live: 'news',
  map: 'map',
  files: 'files',
};
export function areaText(m: Messages, route: string): string {
  const area = AREAS[route.split('/')[1] ?? ''] ?? 'general';
  return area in m.watch.areas ? m.watch.areas[area as Area] : m.panel.role[area as AccountRole];
}
